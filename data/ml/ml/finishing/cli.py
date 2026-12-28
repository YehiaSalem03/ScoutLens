"""`python -m ml finishing evaluate|card|all`: the hierarchical finishing report (aggregate numbers only)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.common.config import ML_ROOT, load_config
from ml.common.evaluate import fast_log_loss

from . import model

COMMANDS = ("evaluate", "card", "all")


def load_shots(db: Path, comp_season: str) -> pd.DataFrame:
    import duckdb

    con = duckdb.connect(str(db), read_only=True)
    try:
        return con.execute(
            """SELECT s.match_id, s.player_id, s.xg, s.is_goal::INTEGER AS is_goal, m.match_date, ps.position_group AS "group"
               FROM shots s JOIN matches m ON m.match_id = s.match_id
               JOIN (SELECT player_id, any_value(position_group) AS position_group FROM player_season
                     WHERE comp_season = ? GROUP BY player_id) ps ON ps.player_id = s.player_id
               WHERE m.comp_season = ? AND NOT s.is_penalty AND s.xg IS NOT NULL AND ps.position_group IS NOT NULL
                 AND ps.position_group <> 'GK'""",
            [comp_season, comp_season],
        ).df()
    finally:
        con.close()


def evaluate(shots: pd.DataFrame, cfg: dict[str, Any]) -> dict[str, Any]:
    fc = cfg["finishing"]
    level = cfg["level"]
    fit = model.fit_model(shots)
    post = model.player_posterior(shots, fit, level)
    scored = post[post["n_shots"] >= fc["min_shots"]]
    distinct = int(((scored["lo"] > 0) | (scored["hi"] < 0)).sum())

    # Cluster bootstrap over matches for tau and the position offsets.
    rng = np.random.default_rng(fc["seed"])
    matches = shots["match_id"].unique()
    by_match = {m: g for m, g in shots.groupby("match_id")}
    deltas = []
    for _ in range(fc["n_boot"]):
        pick = rng.choice(matches, len(matches))
        f = model.fit_model(
            pd.concat([by_match[m] for m in pick], ignore_index=True), fit.groups, np.r_[fit.delta, np.log(fit.tau)]
        )
        deltas.append(f.delta)
    d = np.vstack(deltas)
    upper = model.tau_upper_limit(shots, fit, np.linspace(0.02, 0.4, 20))

    # Out of sample: fit on odd matches, score even ones, with and without the player effect.
    order = shots.sort_values(["match_date", "match_id"])["match_id"].drop_duplicates().tolist()
    odd_set = set(order[1::2])
    odd, even = shots[shots["match_id"].isin(odd_set)], shots[~shots["match_id"].isin(odd_set)]
    fit_odd = model.fit_model(odd, fit.groups)
    post_odd = model.player_posterior(odd, fit_odd, level)
    y = even["is_goal"].to_numpy(dtype=float)
    preds = {
        "xg_only": np.clip(even["xg"].to_numpy(dtype=float), 1e-6, 1 - 1e-6),
        "xg_plus_position": model.predict(even, fit_odd, None),
        "xg_plus_position_and_player": model.predict(even, fit_odd, post_odd),
    }
    ll = {k: fast_log_loss(y, p) for k, p in preds.items()}
    groups = even["match_id"].to_numpy()
    members = [np.flatnonzero(groups == g) for g in np.unique(groups)]
    diffs = []
    rng = np.random.default_rng(fc["seed"] + 1)
    for _ in range(1000):
        idx = np.concatenate([members[i] for i in rng.integers(0, len(members), len(members))])
        diffs.append(
            fast_log_loss(y[idx], preds["xg_plus_position_and_player"][idx])
            - fast_log_loss(y[idx], preds["xg_plus_position"][idx])
        )
    lo, hi = np.percentile(diffs, [2.5, 97.5])

    # Stability: does the player effect from odd matches agree with the one from even matches?
    fit_even = model.fit_model(even, fit.groups)
    post_even = model.player_posterior(even, fit_even, level)
    both = post_odd.merge(post_even, on="player_id", suffixes=("_odd", "_even"))
    both = both[(both["n_shots_odd"] >= 3) & (both["n_shots_even"] >= 3)]
    raw = shots.assign(res=shots["is_goal"] - shots["xg"])
    half = raw["match_id"].isin(odd_set)
    r_odd = raw[half].groupby("player_id")["res"].mean()
    r_even = raw[~half].groupby("player_id")["res"].mean()
    n_odd, n_even = raw[half].groupby("player_id").size(), raw[~half].groupby("player_id").size()
    keep = r_odd.index.intersection(r_even.index)
    keep = keep[(n_odd.loc[keep] >= 3) & (n_even.loc[keep] >= 3)]

    return {
        "n_shots": int(len(shots)),
        "n_players": int(len(post)),
        "n_scored_players": int(len(scored)),
        "min_shots": fc["min_shots"],
        "tau": {"estimate": fit.tau, "at_lower_bound": bool(fit.tau < 0.003), "upper95": upper},
        "position_offset": {
            g: {
                "estimate": float(fit.delta[i]),
                "lo": float(np.percentile(d[:, i], 2.5)),
                "hi": float(np.percentile(d[:, i], 97.5)),
            }
            for i, g in enumerate(fit.groups)
        },
        "distinguishable_players": distinct,
        "level": level,
        "median_interval_width": float(np.median(scored["hi"] - scored["lo"])),
        "out_of_sample": {
            "n_even_shots": int(len(even)),
            "log_loss": ll,
            "player_minus_position": {
                "estimate": ll["xg_plus_position_and_player"] - ll["xg_plus_position"],
                "lo": float(lo),
                "hi": float(hi),
            },
        },
        "stability": {
            "n_players_shrunk": int(len(both)),
            "r_shrunk": float(np.corrcoef(both["mean_odd"], both["mean_even"])[0, 1]),
            "n_players_raw": int(len(keep)),
            "r_raw": float(np.corrcoef(r_odd.loc[keep], r_even.loc[keep])[0, 1]),
        },
    }


def build_card(s: dict[str, Any]) -> str:
    from ml.common.cards import md_table, render_model_card

    oos = s["out_of_sample"]
    diff = oos["player_minus_position"]
    verdict = (
        "predicts even-half goals better than xG and position alone"
        if diff["hi"] < 0
        else "does not measurably predict even-half goals better than xG and position alone"
    )
    card = {
        "title": "Hierarchical finishing model, v1",
        "summary": (
            f"A logistic model with xG as the baseline, a position offset and a shrunk player effect. The player effect {verdict}: "
            f"held-out log loss difference {diff['estimate']:+.4f}, 95% CI [{diff['lo']:+.4f}, {diff['hi']:+.4f}]. "
            f"Only {s['distinguishable_players']} of {s['n_scored_players']} players with {s['min_shots']}+ shots have an {100 * s['level']:.0f}% interval that excludes zero."
        ),
        "details": [
            "goal ~ Bernoulli(sigmoid(logit(xG) + position offset + player effect)), player effect ~ Normal(0, tau^2). xG is the shipped model.",
            "Fitted by empirical Bayes: position offsets and tau by maximum marginal likelihood, the player integral exact by 25-node Gauss-Hermite quadrature; player posteriors are closed-form sums over the same nodes. PyMC was not used because it needs a C compiler this machine lacks.",
            (
                f"Player-effect spread tau: maximum-likelihood estimate {s['tau']['estimate']:.4f} log-odds"
                + (" (at the lower bound of the search, i.e. zero)" if s["tau"]["at_lower_bound"] else "")
                + f"; a likelihood-ratio test at the zero boundary rejects every tau above {s['tau']['upper95']:.2f} (one-sided 95%). "
                "A bootstrap interval is not given: at the boundary it collapses onto the estimate and says nothing."
            ),
        ],
        "intended_use": [
            "Say how much of a player's finishing record is skill rather than luck, with an interval.",
            "Not a ranking of finishers: with one season the intervals are wide and most players are indistinguishable from xG.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only: {s['n_shots']} non-penalty outfield shots, {s['n_players']} players.",
            "Only aggregate figures are committed.",
        ],
        "tables": [
            {
                "heading": "Position offsets (log-odds added to xG)",
                "note": "Positive means the group scores more often than the xG model says.",
                "header": ["Group", "Offset [95% CI]"],
                "rows": [
                    [g, f"{v['estimate']:+.3f} [{v['lo']:+.3f}, {v['hi']:+.3f}]"]
                    for g, v in s["position_offset"].items()
                ],
            },
            {
                "heading": f"Out of sample (fit on odd matches, score {oos['n_even_shots']} even-match shots)",
                "header": ["Predictor", "Log loss"],
                "rows": [[k, f"{v:.4f}"] for k, v in oos["log_loss"].items()],
            },
            {
                "heading": "Stability of the finishing estimate (odd matches against even matches)",
                "note": "Correlation of each player's estimate in the two halves, for players with 3+ shots in each. Shrinking should raise it.",
                "header": ["Estimate", "Players", "Correlation"],
                "rows": [
                    [
                        "Raw (goals minus xG per shot)",
                        s["stability"]["n_players_raw"],
                        f"{s['stability']['r_raw']:+.3f}",
                    ],
                    ["Shrunk player effect", s["stability"]["n_players_shrunk"], f"{s['stability']['r_shrunk']:+.3f}"],
                ],
            },
        ],
        "limitations": [
            "Compared with Bayes-xG by model class, not by number: it fits the same structure by MCMC on its own data and feature set; its published figures were not reproduced here.",
            f"One season: {s['n_shots']:,} shots over {s['n_players']} players is little data for a skill that is, in the literature, small. The honest result may be 'indistinguishable from xG'.",
            "The player effect is one number per player, not per shot type, so a header specialist and a long-range shooter are pooled.",
            "xG is itself fitted on the same season; its errors are absorbed by the position offsets and player effects.",
        ],
        "licence": ["Derived from StatsBomb Open Data under its user agreement; no shot or player row is committed."],
    }
    _ = md_table  # keep the import used by the card renderer's table type
    return render_model_card(card)


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = load_config("shrinkage", args.config)
    reports = Path(args.reports)
    reports.mkdir(parents=True, exist_ok=True)
    if args.command == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
    else:
        db = Path(args.duckdb) if args.duckdb else (ML_ROOT / cfg["data"]["duckdb"]).resolve()
        summary = evaluate(load_shots(db, cfg["data"]["comp_season"]), cfg)
        (reports / "metrics.json").write_text(json.dumps(summary, indent=1, default=float) + "\n", encoding="utf-8")
    (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
    return {
        "tau": summary["tau"],
        "out_of_sample": summary["out_of_sample"]["player_minus_position"],
        "stability": summary["stability"],
    }


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml finishing", description=__doc__)
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None)
    ap.add_argument("--duckdb", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "finishing"))
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
