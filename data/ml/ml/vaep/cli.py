"""`python -m ml vaep train|evaluate|export|card|all`."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.common.config import ML_ROOT, add_data_arguments, config_from_args
from ml.common.plots import plot_learning_curve, plot_reliability
from ml.common.tracking import track_run

from . import pipeline
from .card import build_card, render_report
from .export import write_exports
from .reliability import reliability_vs_xt

COMMANDS = ("train", "evaluate", "export", "card", "all")


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("command", choices=COMMANDS)
    ap.add_argument("--config", default=None)
    ap.add_argument("--scope", default=None)
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "vaep"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "vaep"))
    add_data_arguments(ap)


def summarise(data: pipeline.VaepData, fit: pipeline.CrossFit, cfg: dict[str, Any], reports: Path) -> dict[str, Any]:
    matches = pd.read_parquet(
        pipeline.resolve(cfg, "matches"), columns=["match_id", "match_date", "home_team_id", "home_score", "away_score"]
    )
    player_match = pd.read_parquet(
        pipeline.resolve(cfg, "player_match"), columns=["match_id", "player_id", "minutes", "position_group"]
    )
    targets: dict[str, Any] = pipeline.evaluate_targets(data, fit, cfg)
    values = pipeline.values_from(data, fit.oof["scores"]["xgboost"], fit.oof["concedes"]["xgboost"], cfg)
    rcfg = cfg["reliability"]
    summary: dict[str, Any] = {
        "context": {
            "scope": cfg["data"]["scope"],
            "n_actions": int(len(data.actions)),
            "n_matches": int(data.actions["match_id"].nunique()),
            "folds": cfg["folds"]["k"],
            "horizon": cfg["labels"]["horizon"],
            "n_boot": cfg["bootstrap"]["n_boot"],
            "n_features": int(data.x.shape[1]),
            "priors": data.priors,
            "xgb": cfg["xgb"],
        },
        "targets": targets,
        "learning_curve": pipeline.learning_curves(data, cfg),
        "types": pipeline.type_table(data, values),
        "team_validity": pipeline.team_validity(data, values, matches, 500, 7),
        "reliability": reliability_vs_xt(
            data.actions,
            values["vaep"].to_numpy(),
            player_match,
            matches,
            (ML_ROOT / cfg["data"]["xt_grid"]),
            rcfg["min_half_minutes"],
            rcfg["n_boot"],
            rcfg["seed"],
        ),
    }
    reports.mkdir(parents=True, exist_ok=True)
    for t, block in targets.items():
        plot_reliability(
            {
                "XGBoost": {"calibration": block["calibration"]["xgboost"]},
                "Logistic regression": {"calibration": block["calibration"]["logistic_regression"]},
            },
            reports / f"{t}_calibration.png",
            f"VAEP {t}",
            block["n_actions"],
        )
    plot_learning_curve(
        {"P(score)": summary["learning_curve"]["scores"]},
        reports / "learning_curve.png",
        "VAEP learning curve (scoring)",
        "Held-out log loss",
    )
    (reports / "metrics.json").write_text(json.dumps(summary, indent=2, default=float) + "\n", encoding="utf-8")
    (reports / "vaep_eval.md").write_text(render_report(summary), encoding="utf-8")
    return summary


def run(args: argparse.Namespace) -> dict[str, Any]:
    cfg = config_from_args("vaep", args)
    if args.scope:
        cfg["data"]["scope"] = args.scope
    reports, exports = Path(args.reports), Path(args.exports)
    cmd = args.command
    if cmd == "card":
        summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
        mp = exports / "manifest.json"
        manifest = json.loads(mp.read_text(encoding="utf-8")) if mp.exists() else None
        (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
        return {"card": str(reports / "model_card.md")}
    data = pipeline.load_data(cfg)
    out: dict[str, Any] = {"actions": int(len(data.actions)), "priors": data.priors}
    with track_run("vaep", cmd, {"scope": cfg["data"]["scope"], **cfg["xgb"]}) as log:
        fit = pipeline.cross_fit(data, cfg)
        for t in pipeline.TARGETS:
            ll = float(
                np.mean(
                    [
                        pipeline.fast_log_loss(data.y[t][data.fold == f], fit.oof[t]["xgboost"][data.fold == f])
                        for f in range(cfg["folds"]["k"])
                    ]
                )
            )
            out[f"oof_log_loss_{t}"] = ll
            log({f"oof_log_loss_{t}": ll})
        summary = None
        if cmd in ("evaluate", "all"):
            summary = summarise(data, fit, cfg, reports)
        if cmd in ("export", "all"):
            oof = (
                {t: {"log_loss": summary["targets"][t]["point"]["xgboost"]["log_loss"]} for t in pipeline.TARGETS}
                if summary
                else {t: {"log_loss": out[f"oof_log_loss_{t}"]} for t in pipeline.TARGETS}
            )
            manifest = write_exports(exports, data, fit, cfg, oof)
            out["model_id"] = manifest["model_id"]
        if cmd == "all" and summary:
            manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
            (reports / "model_card.md").write_text(build_card(summary, manifest), encoding="utf-8")
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml vaep", description=__doc__)
    add_arguments(ap)
    print(json.dumps(run(ap.parse_args(argv)), indent=2, default=float))
