"""`python -m ml xgot train|evaluate|export|card|all`."""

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
    ap.add_argument("--config", default=None)
    ap.add_argument("--shots", default=None)
    ap.add_argument("--scope", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "xgot"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "xgot"))
    add_data_arguments(ap)


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = config_from_args("xgot", args)
    if args.scope:
        cfg["data"]["scope"] = args.scope
    shots = Path(args.shots) if args.shots else (ML_ROOT / cfg["data"]["shots"]).resolve()
    reports, exports = Path(args.reports), Path(args.exports)
    cmd = args.command
    out: dict[str, Any] = {}
    if cmd == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        mp = exports / "manifest.json"
        manifest = json.loads(mp.read_text(encoding="utf-8")) if mp.exists() else None
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}
    data = pipeline.load_data(shots, cfg)
    trained = pipeline.train(data, cfg)
    if cmd in ("evaluate", "all"):
        summary = pipeline.evaluate(data, trained, cfg, reports)
        out["held_out"] = summary["harness"]["held_out"]["point"]["xgot_lr"]
    if cmd in ("export", "all"):
        held = pipeline.held_out_from_report(reports)
        out["shipped"] = pipeline.export(data, trained, cfg, exports, held)["shipped_model_id"]
    if cmd == "all":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
    if cmd == "train":
        out["trained"] = {"c": trained.lr.c, "context_c": trained.context.c}
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml xgot", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
