"""`python -m ml shrinkage train|evaluate|export|card|all`."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from ml.common.config import ML_ROOT, add_data_arguments, config_from_args

from . import data as sdata
from . import export, pipeline
from .card import build_card, plot_gains

COMMANDS = ("train", "evaluate", "export", "card", "all")


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None)
    ap.add_argument("--duckdb", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "shrinkage"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "shrinkage"))
    add_data_arguments(ap)
    ap.add_argument("--metrics", default=None, help="comma-separated metric ids to fit and evaluate (default: all)")


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = config_from_args("shrinkage", args)
    reports, exports = Path(args.reports), Path(args.exports)
    if args.command == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}
    db = Path(args.duckdb) if args.duckdb else (ML_ROOT / cfg["data"]["duckdb"]).resolve()
    matches, counts = sdata.load_duckdb(db, cfg["data"]["comp_season"])
    specs = pipeline.build_specs(counts, cfg)
    if getattr(args, "metrics", None) is not None:
        specs = pipeline.select_specs(specs, args.metrics.split(","))
    out: dict[str, Any] = {}
    fitted = pipeline.fit_priors(matches, counts, specs, cfg)
    priors = export.build_priors(fitted, cfg)
    out["model_id"] = priors["model_id"]
    if args.command in ("evaluate", "all"):
        ranked = sdata.load_ranked_groups(db, cfg["data"]["comp_season"])
        result = pipeline.evaluate_halves(matches, counts, specs, cfg, ranked)
        n_players = int(matches["player_id"].nunique())
        summary = {
            "scope": cfg["data"]["scope"],
            "model_id": priors["model_id"],
            "n_players": n_players,
            "n_player_matches": int(len(matches)),
            "fit_min_minutes": cfg["fit"]["min_minutes"],
            "priors": {m: {"family": v["family"], "groups": len(v["groups"])} for m, v in priors["metrics"].items()},
            "evaluation": result,
        }
        reports.mkdir(parents=True, exist_ok=True)
        (reports / "metrics.json").write_text(json.dumps(summary, indent=1, default=float) + "\n", encoding="utf-8")
        plot_gains(result, reports / "gain_by_metric.png")
        (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
        out["macro_gain"] = result["macro_gain"]
        out["squad_lab"] = result["squad_lab"]
    if args.command in ("export", "all"):
        out["shipped"] = export.write_exports(priors, exports)
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml shrinkage", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
