"""Fit the priors, and check them out of sample on an odd/even split of each player's matches.

The test that matters: fit on one half of every player's matches, predict the other half. A shrunk
estimate that does not beat the raw rate out of sample would be decoration. One season is enough
for it, because the two halves are interleaved in time.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats

from . import core
from .data import add_halves, pearson_dispersion, player_counts, player_rates


@dataclass(frozen=True)
class Spec:
    metric_id: str
    family: str  # gamma | beta | normal
    num: str | None = None
    den: str | None = None


def build_specs(counts: pd.DataFrame, cfg: dict[str, Any]) -> list[Spec]:
    """Every per-90 metric in the counts (gamma, or normal when it can go negative), plus the rate metrics."""
    rates = cfg["rates"]
    unshrunk = set(cfg.get("unshrunk", []))
    skip = set(cfg["support"]) | set(rates) | unshrunk
    low = counts.groupby("metric_id")["total"].min()
    specs = [Spec(m, "normal" if low[m] < 0 else "gamma") for m in sorted(low.index) if m not in skip]
    specs += [Spec(r, "beta", num, den) for r, (num, den) in sorted(rates.items()) if r not in unshrunk]
    return specs


def select_specs(specs: list[Spec], metric_ids: list[str]) -> list[Spec]:
    """The specs of the named metrics only; an id with no spec is a typo or a metric that is not shrunk."""
    unknown = sorted(set(metric_ids) - {s.metric_id for s in specs})
    if unknown:
        raise ValueError(f"no shrinkage spec for {', '.join(map(repr, unknown))}. Check the ids passed to --metrics.")
    return [s for s in specs if s.metric_id in metric_ids]


def aggregate(matches: pd.DataFrame, counts: pd.DataFrame, spec: Spec) -> pd.DataFrame:
    if spec.family == "beta":
        assert spec.num and spec.den
        return player_rates(matches, counts, spec.num, spec.den)
    return player_counts(matches, counts, spec.metric_id)


def fit_group(frame: pd.DataFrame, spec: Spec) -> dict[str, float] | None:
    """The prior (and dispersion) of one position group, or None when there is nothing to fit."""
    if spec.family == "gamma":
        if float(frame["y"].sum()) <= 0:
            return None
        # No floor at 1: an xG or xA total is not a count, so its scale is arbitrary and phi is often below 1.
        phi = pearson_dispersion(frame["pearson"].to_numpy(), frame["n_pos"].to_numpy(), floor=0.02)
        alpha, beta = core.fit_gamma_poisson(frame["y"].to_numpy() / phi, frame["e"].to_numpy())
        return {"alpha": alpha, "beta": beta, "phi": phi}
    if spec.family == "beta":
        if float(frame["k"].sum()) <= 0 or float(frame["k"].sum()) >= float(frame["n"].sum()):
            return None
        deff = pearson_dispersion(frame["pearson"].to_numpy(), frame["n_rows"].to_numpy())
        a, b = core.fit_beta_binomial(frame["k"].to_numpy() / deff, frame["n"].to_numpy() / deff)
        return {"a": a, "b": b, "deff": deff}
    mu, tau2 = core.fit_normal(frame["r"].to_numpy(), frame["s2"].to_numpy())
    return {"mu": mu, "tau2": tau2}


def fit_priors(
    matches: pd.DataFrame,
    counts: pd.DataFrame,
    specs: list[Spec],
    cfg: dict[str, Any],
    min_minutes: float | None = None,
) -> dict[str, dict[str, Any]]:
    """{metric_id: {family, groups: {group: params + n}}} fitted on players with enough minutes.

    The position groups under `unshrunk_groups` in the config get no prior for that metric.
    """
    need = float(cfg["fit"]["min_minutes"] if min_minutes is None else min_minutes)
    unshrunk_groups = cfg.get("unshrunk_groups", {})
    out: dict[str, dict[str, Any]] = {}
    for spec in specs:
        left_out = unshrunk_groups.get(spec.metric_id, ())
        frame = aggregate(matches, counts, spec)
        groups: dict[str, dict[str, float]] = {}
        for group, sub in frame[frame["minutes"] >= need].groupby("group"):
            if group in left_out or len(sub) < cfg["fit"]["min_players"]:
                continue
            params = fit_group(sub, spec)
            if params is not None:
                groups[str(group)] = {**params, "n": float(len(sub))}
        if groups:
            out[spec.metric_id] = {"family": spec.family, "groups": groups}
    return out


def posterior(spec: Spec, params: dict[str, float], frame: pd.DataFrame, level: float) -> core.Posterior:
    if spec.family == "gamma":
        return core.gamma_posterior(
            params["alpha"], params["beta"], params["phi"], frame["y"].to_numpy(), frame["e"].to_numpy(), level
        )
    if spec.family == "beta":
        return core.beta_posterior(
            params["a"], params["b"], params["deff"], frame["k"].to_numpy(), frame["n"].to_numpy(), level
        )
    return core.normal_posterior(params["mu"], params["tau2"], frame["r"].to_numpy(), frame["s2"].to_numpy(), level)


def raw_value(spec: Spec, frame: pd.DataFrame) -> np.ndarray:
    if spec.family == "beta":
        return 100.0 * frame["k"].to_numpy() / frame["n"].to_numpy()
    return frame["r"].to_numpy()


def weight(spec: Spec, frame: pd.DataFrame) -> np.ndarray:
    return frame["n"].to_numpy() if spec.family == "beta" else frame["e"].to_numpy()


def predictive_coverage(
    spec: Spec, params: dict[str, float], train: pd.DataFrame, test: pd.DataFrame, level: float
) -> tuple[np.ndarray, np.ndarray]:
    """Per-player flag for 'the held-out half landed inside the predictive interval', and its width in rate units."""
    z = float(stats.norm.ppf(1 - (1 - level) / 2))
    if spec.family == "gamma":
        lo, hi = core.gamma_predictive_interval(
            params["alpha"],
            params["beta"],
            params["phi"],
            train["y"].to_numpy(),
            train["e"].to_numpy(),
            test["e"].to_numpy(),
            level,
        )
        y = test["y"].to_numpy()
        # A count interval is discrete, so a value on its edge counts as inside (this slightly over-covers).
        return (y >= lo) & (y <= hi), (hi - lo) / test["e"].to_numpy()
    if spec.family == "beta":
        lo, hi = core.beta_predictive_interval(
            params["a"],
            params["b"],
            params["deff"],
            train["k"].to_numpy(),
            train["n"].to_numpy(),
            test["n"].to_numpy(),
            level,
        )
        k = test["k"].to_numpy()
        return (k >= lo) & (k <= hi), 100.0 * (hi - lo) / test["n"].to_numpy()
    post = core.normal_posterior(params["mu"], params["tau2"], train["r"].to_numpy(), train["s2"].to_numpy(), level)
    sd = np.sqrt(post.sd**2 + np.maximum(test["s2"].to_numpy(), 1e-9))
    r = test["r"].to_numpy()
    inside = np.abs(r - post.mean) <= z * sd
    return inside, 2 * z * sd


def _weighted_gain(raw_err: np.ndarray, shr_err: np.ndarray, idx: np.ndarray) -> float:
    return 1.0 - float(shr_err[idx].sum() / raw_err[idx].sum())


def _bootstrap_gain(
    raw_err: np.ndarray, shr_err: np.ndarray, n_boot: int, seed: int
) -> tuple[float, float, np.ndarray]:
    rng = np.random.default_rng(seed)
    n = len(raw_err)
    draws = np.empty(n_boot)
    for b in range(n_boot):
        idx = rng.integers(0, n, n)
        draws[b] = _weighted_gain(raw_err, shr_err, idx)
    lo, hi = np.percentile(draws, [2.5, 97.5])
    return float(lo), float(hi), draws


RANKED_FIELDS = ("ranked_n_players", "ranked_gain", "ranked_gain_lo", "ranked_gain_hi", "ranked_coverage")


def _ranked_score(
    raw_err: np.ndarray, shr_err: np.ndarray, covered: np.ndarray, keep: np.ndarray, ev: dict[str, Any]
) -> dict[str, Any]:
    """The same score on the position groups the metric is ranked for only. The other groups are never shown it (centre-
    backs and cut-backs) and mostly sit near zero, which flatters the interval."""
    if not keep.any():
        return dict.fromkeys(RANKED_FIELDS)
    raw_err, shr_err = raw_err[keep], shr_err[keep]
    lo, hi, _ = _bootstrap_gain(raw_err, shr_err, ev["n_boot"], ev["seed"])
    gain = _weighted_gain(raw_err, shr_err, np.arange(len(raw_err)))
    return dict(zip(RANKED_FIELDS, (int(keep.sum()), gain, lo, hi, float(covered[keep].mean()))))


def evaluate_halves(
    matches: pd.DataFrame,
    counts: pd.DataFrame,
    specs: list[Spec],
    cfg: dict[str, Any],
    ranked: dict[str, set[str]] | None = None,
) -> dict[str, Any]:
    """Fit on odd matches, predict even ones. Returns aggregate numbers only (never a player row).

    `ranked` maps a metric to the position groups it is ranked for; without it the ranked_ fields are null.
    """
    ev, level = cfg["evaluate"], cfg["level"]
    mh = add_halves(matches)
    odd, even = mh[mh["half"] == 1], mh[mh["half"] == 0]
    half_min = float(ev["min_half_minutes"])
    rows: list[dict[str, Any]] = []
    macro_draws: list[np.ndarray] = []
    fits: dict[str, tuple[Spec, dict[str, dict[str, float]], pd.DataFrame, pd.DataFrame]] = {}

    for spec in specs:
        tr, te = aggregate(odd, counts, spec), aggregate(even, counts, spec)
        both = tr.merge(te, on="player_id", suffixes=("", "_te"))
        both = both[(both["minutes"] >= half_min) & (both["minutes_te"] >= half_min)]
        if spec.family == "beta":
            both = both[both["n_te"] > 0]
        priors = fit_priors(odd, counts, [spec], {**cfg, "fit": {**cfg["fit"], "min_minutes": half_min}}, half_min)
        groups = priors.get(spec.metric_id, {}).get("groups", {})
        parts_tr: list[tuple[str, dict[str, float], pd.DataFrame]] = []
        for group, params in groups.items():
            sel = both[both["group"] == group]
            if len(sel) < 10:
                continue
            parts_tr.append((group, params, sel))
        if not parts_tr:
            continue
        raw_err: list[np.ndarray] = []
        shr_err: list[np.ndarray] = []
        minutes_total: list[np.ndarray] = []
        covered: list[np.ndarray] = []
        widths: list[np.ndarray] = []
        scored_groups: list[np.ndarray] = []
        used_tr: list[pd.DataFrame] = []
        used_te: list[pd.DataFrame] = []
        for group, params, sel in parts_tr:
            scored_groups.append(np.full(len(sel), group))
            tr_cols = [c for c in sel.columns if not c.endswith("_te") and c != "player_id"]
            te_cols = [c for c in sel.columns if c.endswith("_te")]
            tr_part = sel[["player_id", *tr_cols]].reset_index(drop=True)
            te_part = (
                sel[te_cols]
                .rename(columns=lambda c: c[:-3])
                .assign(player_id=sel["player_id"].to_numpy())
                .reset_index(drop=True)
            )
            post = posterior(spec, params, tr_part, level)
            target = raw_value(spec, te_part)
            w = weight(spec, te_part)
            raw_err.append(w * (raw_value(spec, tr_part) - target) ** 2)
            shr_err.append(w * (post.mean - target) ** 2)
            minutes_total.append(tr_part["minutes"].to_numpy() + te_part["minutes"].to_numpy())
            inside, width = predictive_coverage(spec, params, tr_part, te_part, level)
            covered.append(inside)
            widths.append(width)
            used_tr.append(tr_part)
            used_te.append(te_part)
        re_, se_ = np.concatenate(raw_err), np.concatenate(shr_err)
        mins = np.concatenate(minutes_total)
        cov = np.concatenate(covered)
        lo, hi, draws = _bootstrap_gain(re_, se_, ev["n_boot"], ev["seed"])
        macro_draws.append(draws)
        short = mins < ev["long_minutes"]
        gain = _weighted_gain(re_, se_, np.arange(len(re_)))
        rows.append(
            {
                "metric_id": spec.metric_id,
                "family": spec.family,
                "n_players": int(len(re_)),
                "n_short": int(short.sum()),
                "gain": gain,
                "gain_lo": lo,
                "gain_hi": hi,
                "gain_short": _weighted_gain(re_, se_, np.flatnonzero(short)) if short.sum() >= 10 else None,
                "coverage": float(cov.mean()),
                "median_width": float(np.median(np.concatenate(widths))),
                **_ranked_score(
                    re_,
                    se_,
                    cov,
                    np.isin(np.concatenate(scored_groups), sorted((ranked or {}).get(spec.metric_id, ()))),
                    ev,
                ),
            }
        )
        fits[spec.metric_id] = (
            spec,
            groups,
            pd.concat(used_tr, ignore_index=True),
            pd.concat(used_te, ignore_index=True),
        )

    gains = np.array([r["gain"] for r in rows])
    macro = np.mean(np.vstack(macro_draws), axis=0)
    mlo, mhi = np.percentile(macro, [2.5, 97.5])
    n_players = np.array([r["n_players"] for r in rows])
    cov_all = float(np.average([r["coverage"] for r in rows], weights=n_players))
    return {
        "level": level,
        "min_half_minutes": half_min,
        "rows": rows,
        "macro_gain": {"estimate": float(gains.mean()), "lo": float(mlo), "hi": float(mhi)},
        "metrics_improved": int((gains > 0).sum()),
        "metrics_total": len(rows),
        "coverage_overall": cov_all,
        "squad_lab": squad_lab_check(matches, counts, specs, cfg, fits),
    }


def squad_lab_check(
    matches: pd.DataFrame,
    counts: pd.DataFrame,
    specs: list[Spec],
    cfg: dict[str, Any],
    fits: dict[str, tuple[Spec, dict[str, dict[str, float]], pd.DataFrame, pd.DataFrame]],
) -> dict[str, Any] | None:
    """Coverage of the Squad lab's contribution range: the new posterior interval against the old split-half one.

    Contribution = the sum of the configured components per 90. Three intervals around the odd-half
    contribution, each scored against the realised even-half contribution:
      split-half: raw odd value +/- |h1 - h2| / 2 (one 'standard error', stated about 68%), the old range;
      posterior (rate): shrunk mean +/- z sd of the rate itself, the new Squad lab range;
      predictive: the same plus the noise of the even half's own finite minutes.
    The rate interval is NOT expected to cover the realised half at its stated level, because a realised
    per-90 carries sampling noise the rate does not. The predictive one is the calibration check.
    """
    ev, level = cfg["evaluate"], cfg["level"]
    parts = ev["squad_lab"]
    if any(p not in fits for p in parts):
        return None
    z = float(stats.norm.ppf(1 - (1 - level) / 2))
    keys: pd.Index | None = None
    for part in parts:
        tr_all = fits[part][2].set_index("player_id")
        keep = tr_all.index[tr_all["group"].isin(ev["squad_lab_groups"])]
        keys = keep if keys is None else keys.intersection(keep)
    if keys is None or len(keys) < 30:
        return None
    mean, var_post, var_samp, raw, realised = (np.zeros(len(keys)) for _ in range(5))
    e_te = np.zeros(len(keys))
    for part in parts:
        spec, groups, tr, te = fits[part]
        tr_i, te_i = tr.set_index("player_id").loc[keys], te.set_index("player_id").loc[keys]
        m = np.zeros(len(keys))
        v = np.zeros(len(keys))
        s = np.zeros(len(keys))
        for group, params in groups.items():
            sel = (tr_i["group"] == group).to_numpy()
            if not sel.any():
                continue
            post = posterior(spec, params, tr_i[sel].reset_index(), level)
            m[sel], v[sel] = post.mean, post.sd**2
            s[sel] = params.get("phi", 1.0) * np.maximum(post.mean, 0) / te_i["e"].to_numpy()[sel]
        mean = mean + m
        var_post = var_post + v
        var_samp = var_samp + s
        raw = raw + tr_i["r"].to_numpy()
        realised = realised + te_i["r"].to_numpy()
        e_te = te_i["e"].to_numpy()
    rate_in = np.abs(realised - mean) <= z * np.sqrt(var_post)
    pred_in = np.abs(realised - mean) <= z * np.sqrt(var_post + var_samp)
    se = _split_half_se(matches, counts, parts, keys)
    sh_in = np.abs(realised - raw) <= se
    return {
        "components": parts,
        "n_players": int(len(keys)),
        "level": level,
        "split_half_stated": 0.68,
        "split_half_coverage": float(sh_in.mean()),
        "split_half_median_halfwidth": float(np.median(se)),
        "posterior_rate_coverage": float(rate_in.mean()),
        "posterior_rate_median_halfwidth": float(np.median(z * np.sqrt(var_post))),
        "predictive_coverage": float(pred_in.mean()),
        "predictive_median_halfwidth": float(np.median(z * np.sqrt(var_post + var_samp))),
        "mean_even_minutes": float(np.mean(e_te) * 90.0),
    }


def _split_half_se(matches: pd.DataFrame, counts: pd.DataFrame, parts: list[str], keys: pd.Index) -> np.ndarray:
    """The old Squad lab standard error, |h1 - h2| / 2, on each player's odd matches in date order."""
    mh = add_halves(matches)
    odd = mh[(mh["half"] == 1) & mh["player_id"].isin(keys)].copy()
    odd["rank"] = odd.groupby("player_id").cumcount()
    odd["n"] = odd.groupby("player_id")["match_id"].transform("size")
    odd["part"] = (odd["rank"] >= np.ceil(odd["n"] / 2)).astype(int)
    c = counts[counts["metric_id"].isin(parts)].groupby(["player_id", "match_id"])["total"].sum().rename("x")
    odd = odd.join(c, on=["player_id", "match_id"])
    odd["x"] = odd["x"].fillna(0.0)
    g = odd.groupby(["player_id", "part"]).agg(x=("x", "sum"), m=("minutes", "sum")).reset_index()
    g["rate"] = g["x"] / g["m"] * 90.0
    wide = g.pivot(index="player_id", columns="part", values="rate").reindex(keys)
    h = wide.fillna(0.0).to_numpy()
    return np.abs(h[:, 0] - h[:, 1]) / 2.0
