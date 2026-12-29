"""`python -m ml similarity evaluate|export|card|speed|all`."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import pandas as pd

from ml.common.bootstrap import paired_difference
from ml.common.config import ML_ROOT, add_data_arguments, config_from_args
from ml.common.tracking import track_run
from ml.shrinkage import data as sdata

from . import benchmark, data, export, speed
from .card import build_card, plot_curve, plot_recall
from .scorers import CANDIDATES

COMMANDS = ("evaluate", "export", "card", "speed", "all")
RULE_TEXT = (
    "a candidate qualifies when its paired difference to the baseline excludes zero at recall@1 and recall@5 in the right direction; "
    "the qualifier with the best recall@5 ships, unless a candidate that keeps the page's cosine score is not distinguishable from it; "
    "with no qualifier the baseline stays."
)


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "similarity"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "similarity"))
    add_data_arguments(ap)
    ap.add_argument(
        "--ship",
        choices=export.SERVABLE,
        default=None,
        help="ship this method whatever the decision rule picks",
    )


def load_groups(cfg: dict[str, Any], min_half_minutes: float) -> list[data.GroupHalves]:
    parquet = (ML_ROOT / cfg["data"]["parquet"]).resolve()
    dims, keys = data.load_dims(parquet)
    matches, counts = sdata.load_duckdb((ML_ROOT / cfg["data"]["duckdb"]).resolve(), cfg["data"]["comp_season"])
    vectors = pd.read_parquet(parquet / "player_vectors.parquet")
    out = []
    for group in dims:
        built = data.build_group_halves(
            group, dims[group], keys.get(group, []), vectors, matches, counts, cfg["data"]["comp_season"]
        )
        if built is not None:
            out.append(data.eligible(built, min_half_minutes))
    return out


def summarise(cfg: dict[str, Any], ship: str | None = None) -> tuple[dict[str, Any], list[data.GroupHalves]]:
    ev, dec = cfg["evaluate"], cfg["decision"]
    names = list(CANDIDATES)
    groups = load_groups(cfg, ev["min_half_minutes"])
    result = benchmark.evaluate(
        groups, names, ev["seed"], ev["n_boot"], ev["folds"], dec["baseline"], dec["cosine_scored"]
    )
    if ship:
        picked = result["decision"]["shipped"]
        result["decision"] = {
            **result["decision"],
            "shipped": ship,
            "reason": "fixed with --ship, not chosen by this run's decision rule",
            "fresh_choice": picked,
        }
    shipped = result["decision"]["shipped"]
    curve_names = [dec["baseline"]] + ([shipped] if shipped != dec["baseline"] else [])
    curve = benchmark.learning_curve(
        groups, curve_names, ev["seed"], ev["folds"], ev["curve_fractions"], ev["curve_repeats"]
    )
    sensitivity = []
    for minutes in [ev["min_half_minutes"], *ev["sensitivity_minutes"]]:
        gs = groups if minutes == ev["min_half_minutes"] else load_groups(cfg, minutes)
        pair = [dec["baseline"], shipped] if shipped != dec["baseline"] else [dec["baseline"]]
        r = benchmark.pooled_ranks(gs, pair, ev["seed"], ev["folds"])
        hits = {n: (r["pooled"][n] <= 5).astype(float) for n in pair}
        from ml.common.bootstrap import bootstrap_draws

        zeros = r["cluster"] * 0.0
        draws = bootstrap_draws(
            zeros, hits, r["cluster"], ev["n_boot"], ev["seed"], {"recall": lambda y, p: float(p.mean())}
        )
        point = {n: {"recall": float(h.mean())} for n, h in hits.items()}
        paired = (
            paired_difference(draws, point, shipped, dec["baseline"], "recall") if shipped != dec["baseline"] else None
        )
        sensitivity.append(
            {
                "min_half_minutes": minutes,
                "n_players": int(sum(len(g.player_ids) for g in gs)),
                "baseline_recall5": point[dec["baseline"]]["recall"],
                "shipped_recall5": point[shipped]["recall"],
                "paired_recall5": paired,
            }
        )
    whitening, _ = export.build_whitening(groups, 1, ev["seed"]) if shipped == "noise_whitened_cosine" else ({}, {})
    summary = {
        "scope": cfg["data"]["scope"],
        "min_half_minutes": ev["min_half_minutes"],
        "n_boot": ev["n_boot"],
        "folds": ev["folds"],
        "similarity_id": export.similarity_id(whitening) if whitening else "none",
        "reconstruction_error": max(g.reconstruction_error for g in groups),
        "decision_rule": {"baseline": dec["baseline"], "text": RULE_TEXT},
        "evaluation": result,
        "learning_curve": curve,
        "sensitivity": sensitivity,
    }
    return summary, groups


def speed_report(cfg: dict[str, Any], reports: Path) -> dict[str, Any]:
    matches, _ = sdata.load_duckdb((ML_ROOT / cfg["data"]["duckdb"]).resolve(), cfg["data"]["comp_season"])
    halves = sdata.add_halves(matches)[["player_id", "match_id", "half"]]
    events = (ML_ROOT / cfg["data"]["parquet"]).resolve() / "events"
    groups = load_groups(cfg, cfg["evaluate"]["min_half_minutes"])
    result = speed.run(groups, events, halves, cfg["evaluate"], reports)
    return {"report": str(reports / "speed.md"), "recall": result["recall"]}


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = config_from_args("similarity", args)
    reports, exports = Path(args.reports), Path(args.exports)
    if args.command == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}
    if args.command == "speed":
        return speed_report(cfg, reports)
    summary, groups = summarise(cfg, getattr(args, "ship", None))
    out: dict[str, Any] = {"decision": summary["evaluation"]["decision"]}
    if args.command in ("evaluate", "all"):
        reports.mkdir(parents=True, exist_ok=True)
        (reports / "metrics.json").write_text(json.dumps(summary, indent=1, default=float) + "\n", encoding="utf-8")
        plot_recall(summary, reports / "recall.png")
        plot_curve(summary, reports / "learning_curve.png")
        (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
        shipped = summary["evaluation"]["decision"]["shipped"]
        with track_run(
            "similarity", "evaluate", {"shipped": shipped, "min_half_minutes": cfg["evaluate"]["min_half_minutes"]}
        ) as log:
            log(
                {
                    f"{k.replace('@', '_at_')}_{n}": m["recall"][k]["estimate"]
                    for n, m in summary["evaluation"]["models"].items()
                    for k in ("recall@1", "recall@5")
                }
            )
    if args.command in ("export", "all"):
        out["manifest"] = export.write_exports(groups, cfg, summary["evaluation"]["decision"], exports)
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml similarity", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
