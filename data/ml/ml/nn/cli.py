"""`python -m ml nn train|evaluate|card|all`. Needs torch (`pip install -e .[dl]`).

`evaluate` fits the network on the five folds, runs the benchmark, writes the report, applies the decision rule and
writes `exports/nn/manifest.json` (and the ONNX files only if the network wins). `train` only fits and prints the
out-of-fold log loss. `card` renders the model card from the last `evaluate`.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np

from ml.common.config import ML_ROOT, load_config
from ml.common.plots import plot_learning_curve, plot_reliability
from ml.common.tracking import track_run
from ml.vaep import pipeline as vaep

from . import pipeline
from .card import build_card, render_report
from .export import write_exports

COMMANDS = ("train", "evaluate", "card", "all")


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None)
    ap.add_argument("--scope", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "nn"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "nn"))


def summarise(
    data: vaep.VaepData, bench: pipeline.Benchmark, cfg: dict[str, Any], reports: Path, with_curves: bool = True
) -> dict[str, Any]:
    targets = pipeline.evaluate_targets(data, bench, cfg)
    summary: dict[str, Any] = {
        "context": {
            "scope": cfg["data"]["scope"],
            "n_actions": int(len(data.actions)),
            "n_matches": int(data.actions["match_id"].nunique()),
            "folds": cfg["folds"]["k"],
            "horizon": cfg["labels"]["horizon"],
            "n_boot": cfg["bootstrap"]["n_boot"],
            "n_features": int(data.x.shape[1]),
            "net": cfg["net"],
            "train": cfg["train"],
            "threads": cfg["train"]["threads"],
            "rule": cfg["decision"]["rule"],
        },
        "targets": targets,
        "decision": pipeline.decide(targets),
        "cost": pipeline.cost_summary(bench.cost),
        "learning_curve": pipeline.learning_curves(data, cfg) if with_curves else {},
    }
    reports.mkdir(parents=True, exist_ok=True)
    for t, block in targets.items():
        plot_reliability(
            {
                "XGBoost": {"calibration": block["calibration"]["xgboost"]},
                "Transformer": {"calibration": block["calibration"]["neural"]},
            },
            reports / f"{t}_calibration.png",
            f"Neural benchmark, {t}",
            block["n_actions"],
        )
    if with_curves:
        lc = summary["learning_curve"]
        plot_learning_curve(
            {"XGBoost": lc["xgboost"]["scores"], "Transformer": lc["neural"]["scores"]},
            reports / "learning_curve.png",
            "Learning curve (scoring)",
            "Held-out log loss",
        )
    (reports / "metrics.json").write_text(json.dumps(summary, indent=2, default=float) + "\n", encoding="utf-8")
    (reports / "nn_eval.md").write_text(render_report(summary), encoding="utf-8")
    return summary


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = load_config("nn", args.config)
    if args.scope:
        cfg["data"]["scope"] = args.scope
    reports, exports = Path(args.reports), Path(args.exports)
    if args.command == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        mp = exports / "manifest.json"
        manifest = json.loads(mp.read_text(encoding="utf-8")) if mp.exists() else None
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}
    data = vaep.load_data(cfg)
    out: dict[str, Any] = {"actions": int(len(data.actions))}
    with track_run(
        "nn", args.command, {"scope": cfg["data"]["scope"], **{f"net_{k}": v for k, v in cfg["net"].items()}}
    ) as log:
        bench = pipeline.cross_fit(data, cfg, log)
        for t in vaep.TARGETS:
            for m in ("xgboost", "neural"):
                ll = float(
                    np.mean(
                        [
                            pipeline.fast_log_loss(data.y[t][data.fold == f], bench.oof[t][m][data.fold == f])
                            for f in range(cfg["folds"]["k"])
                        ]
                    )
                )
                out[f"oof_log_loss_{t}_{m}"] = ll
                log({f"oof_log_loss_{t}_{m}": ll})
        if args.command in ("evaluate", "all"):
            summary = summarise(data, bench, cfg, reports)
            manifest = write_exports(exports, bench.nets, cfg, summary["decision"], summary)
            out["decision"] = summary["decision"]["verdict"]
            out["model_id"] = manifest["model_id"]
            if args.command == "all":
                (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml nn", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
