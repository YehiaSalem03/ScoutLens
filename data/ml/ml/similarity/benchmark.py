"""Same-player retrieval: does a ranking find a player's other half-season among all the players of the group?

For every player, the query is one half-season vector and the gallery holds the OTHER half of every player in
the position group (the player's own other half is the one right answer). A query is a hit at k when the right
answer is in the top k. Both directions (half 0 -> half 1 and back) count as queries; a player's two queries
move together in the bootstrap, so the intervals resample players, not queries.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from ml.common.bootstrap import bootstrap_draws, paired_difference, summarise_ci

from .data import GroupHalves
from .scorers import CANDIDATES, Training

KS = (1, 5)


def _player_folds(n: int, folds: int, seed: int) -> np.ndarray:
    """A balanced random fold id per player."""
    rng = np.random.default_rng(seed)
    return rng.permutation(np.arange(n) % folds)


def group_ranks(
    g: GroupHalves, names: list[str], seed: int, folds: int, fit_fraction: float = 1.0
) -> dict[str, np.ndarray]:
    """rank[name][i, direction] = 1 + the number of gallery players scored strictly above the right one.

    A learned candidate is fitted on the players outside the query's fold; `fit_fraction` keeps only that share of
    them (the learning curve)."""
    n = len(g.player_ids)
    fold = _player_folds(n, min(folds, n), seed)
    rng = np.random.default_rng(seed + 1)
    ranks = {name: np.zeros((n, 2), dtype=int) for name in names}
    diff = g.z_half[:, 0, :] - g.z_half[:, 1, :]
    for f in sorted(set(fold.tolist())):
        held = fold == f
        pool = np.flatnonzero(~held)
        if fit_fraction < 1.0:
            pool = np.sort(rng.choice(pool, size=max(3, int(round(fit_fraction * len(pool)))), replace=False))
        train = Training(z_full=g.z_full[pool], half_diff=diff[pool], key_mask=g.key_mask)
        for name in names:
            scorer = CANDIDATES[name](train)
            for d in (0, 1):
                scores = scorer(g.z_half[held, d, :], g.z_half[:, 1 - d, :])  # (held, n)
                truth = scores[np.arange(held.sum()), np.flatnonzero(held)]
                ranks[name][held, d] = 1 + (scores > truth[:, None] + 1e-12).sum(axis=1)
    return ranks


def pooled_ranks(
    groups: list[GroupHalves], names: list[str], seed: int, folds: int, fit_fraction: float = 1.0
) -> dict[str, Any]:
    per_group = {g.group: group_ranks(g, names, seed + gi, folds, fit_fraction) for gi, g in enumerate(groups)}
    cluster = np.asarray([gi * 10_000 + int(p) for gi, g in enumerate(groups) for p in g.player_ids for _ in (0, 1)])
    pooled = {name: np.concatenate([per_group[g.group][name].reshape(-1) for g in groups]) for name in names}
    return {"per_group": per_group, "cluster": cluster, "pooled": pooled}


def chance_recall(groups: list[GroupHalves], k: int) -> float:
    """Expected recall@k of a random ranking, pooled over the queries."""
    return float(
        sum(min(k, len(g.player_ids)) / len(g.player_ids) * 2 * len(g.player_ids) for g in groups)
        / sum(2 * len(g.player_ids) for g in groups)
    )


def decide(
    models: dict[str, Any], baseline: str, cosine_scored: list[str], best_vs_other: dict[str, dict[str, Any]]
) -> dict[str, Any]:
    """The pre-stated rule (see configs/similarity.yaml)."""
    qualifying = [
        n
        for n, m in models.items()
        if n != baseline
        and all(m["paired"][f"recall@{k}"]["estimate"] > 0 and m["paired"][f"recall@{k}"]["excludes_zero"] for k in KS)
    ]
    if not qualifying:
        return {
            "shipped": baseline,
            "reason": "no candidate beats the baseline at both recall@1 and recall@5 with an interval that excludes zero",
            "qualifying": [],
            "best": None,
        }
    best = max(qualifying, key=lambda n: models[n]["recall"]["recall@5"]["estimate"])
    shipped, reason = best, "highest recall@5 among the candidates that beat the baseline at both k"
    for n in qualifying:
        if n != best and n in cosine_scored and best not in cosine_scored and n in best_vs_other:
            d = best_vs_other[n]
            if not any(d[f"recall@{k}"]["excludes_zero"] for k in KS):
                shipped = n
                reason = f"not distinguishable from {best} (paired intervals include zero) and keeps the cosine score the page shows"
                break
    return {"shipped": shipped, "reason": reason, "qualifying": qualifying, "best": best}


def evaluate(
    groups: list[GroupHalves],
    names: list[str],
    seed: int,
    n_boot: int,
    folds: int,
    baseline: str,
    cosine_scored: list[str],
) -> dict[str, Any]:
    """Pooled and per-group recall@k with player-level bootstrap intervals and paired differences to the baseline."""
    r = pooled_ranks(groups, names, seed, folds)
    pooled, cluster = r["pooled"], r["cluster"]
    zeros = np.zeros(len(cluster))
    out: dict[str, Any] = {
        "n_queries": int(len(cluster)),
        "n_players": int(len(cluster) // 2),
        "chance": {},
        "models": {},
    }
    draws_k: dict[int, Any] = {}
    point_k: dict[int, Any] = {}
    for k in KS:
        hits = {name: (pooled[name] <= k).astype(float) for name in names}
        draws = bootstrap_draws(zeros, hits, cluster, n_boot, seed, {"recall": lambda y, p: float(p.mean())})
        point = {name: {"recall": float(h.mean())} for name, h in hits.items()}
        draws_k[k], point_k[k] = draws, point
        ci = summarise_ci(draws, point)
        out["chance"][f"recall@{k}"] = chance_recall(groups, k)
        for name in names:
            body = out["models"].setdefault(name, {"recall": {}, "paired": {}, "mrr": None, "per_group": {}})
            body["recall"][f"recall@{k}"] = ci[name]["recall"]
            if name != baseline:
                body["paired"][f"recall@{k}"] = paired_difference(draws, point, name, baseline, "recall")
    mrr = {n: 1.0 / pooled[n] for n in names}
    mrr_draws = bootstrap_draws(zeros, mrr, cluster, n_boot, seed, {"mrr": lambda y, p: float(p.mean())})
    mrr_ci = summarise_ci(mrr_draws, {n: {"mrr": float(mrr[n].mean())} for n in names})
    for name in names:
        out["models"][name]["mrr"] = mrr_ci[name]["mrr"]
        out["models"][name]["median_rank"] = float(np.median(pooled[name]))
        for g in groups:
            rk = r["per_group"][g.group][name].reshape(-1)
            out["models"][name]["per_group"][g.group] = {
                "n_players": int(len(g.player_ids)),
                "recall@1": float((rk <= 1).mean()),
                "recall@5": float((rk <= 5).mean()),
            }
    # The decision needs the best candidate against each other qualifying one, on the same resamples.
    prelim = decide(out["models"], baseline, cosine_scored, {})
    best_vs_other: dict[str, dict[str, Any]] = {}
    if prelim["best"]:
        for n in prelim["qualifying"]:
            if n != prelim["best"]:
                best_vs_other[n] = {
                    f"recall@{k}": paired_difference(draws_k[k], point_k[k], prelim["best"], n, "recall") for k in KS
                }
    out["decision"] = decide(out["models"], baseline, cosine_scored, best_vs_other)
    out["best_vs_other"] = best_vs_other
    return out


def learning_curve(
    groups: list[GroupHalves], names: list[str], seed: int, folds: int, fractions: list[float], repeats: int
) -> dict[str, list[dict[str, float]]]:
    """Pooled recall@5 against the share of the other players used to fit a candidate (mean and sd over repeats)."""
    out: dict[str, list[dict[str, float]]] = {n: [] for n in names}
    for frac in fractions:
        runs: dict[str, list[float]] = {n: [] for n in names}
        for rep in range(1 if frac >= 1.0 else repeats):
            r = pooled_ranks(groups, names, seed + 97 * rep, folds, fit_fraction=frac)
            for n in names:
                runs[n].append(float((r["pooled"][n] <= 5).mean()))
        n_fit = float(np.mean([len(g.player_ids) * (folds - 1) / folds * frac for g in groups]))
        for n in names:
            out[n].append(
                {
                    "fraction": frac,
                    "n_players": round(n_fit, 1),
                    "mean": float(np.mean(runs[n])),
                    "sd": float(np.std(runs[n])),
                }
            )
    return out
