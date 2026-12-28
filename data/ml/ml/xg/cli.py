"""`python -m ml xg train|evaluate|export|card|all`."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from ml.common.config import ML_ROOT, add_data_arguments, config_from_args

from . import pipeline
from .card import build_card

COMMANDS = ("train", "evaluate", "export", "card", "all")


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None, help="alternative YAML config (default configs/xg.yaml)")
    ap.add_argument("--shots", default=None, help="shots.parquet (default: the config's data.shots)")
    ap.add_argument("--scope", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "xg"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "xg"))
    add_data_arguments(ap)
    ap.add_argument("--no-cache", action="store_true", help="refit the shipped models instead of reusing the cache")
    ap.add_argument(
        "--winner", choices=("lr", "xgb"), default=None, help="export this family whatever the held-out scores say"
    )


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = config_from_args("xg", args)
    if args.scope:
        cfg["data"]["scope"] = args.scope
    shots = Path(args.shots) if args.shots else (ML_ROOT / cfg["data"]["shots"]).resolve()
    reports, exports = Path(args.reports), Path(args.exports)
    cmd = args.command
    out: dict[str, Any] = {}

    if cmd == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        manifest_path = exports / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else None
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}

    data = pipeline.load_data(shots, cfg)
    trained = pipeline.train(data, cfg, use_cache=not args.no_cache)
    if cmd in ("evaluate", "all"):
        summary = pipeline.evaluate(data, trained, cfg, reports)
        out["held_out"] = summary["harness"]["held_out"]["point"]
    if cmd in ("export", "all"):
        held = pipeline.held_out_from_report(reports)
        manifest = pipeline.export(data, trained, cfg, exports, held, getattr(args, "winner", None))
        out["shipped"] = manifest["shipped_model_id"]
    if cmd == "all":
        manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
    if cmd == "train":
        out["trained"] = {"lr_c": trained.lr.c, "xgb_best_iteration": trained.xgb_params["best_iteration"]}
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml xg", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
