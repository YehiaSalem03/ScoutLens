"""Train, evaluate and export in one command.

    python -m ml.xg.run --shots ../build/parquet/shots.parquet --scope pl1516

Writes reports/xg/{xg_eval.md,calibration.png,metrics.json} and exports/xg/*.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .data import load_shots, open_play_and_set_pieces, penalty_rate, split_by_match
from .evaluate import evaluate_all, plot_calibration, render_markdown
from .export import write_exports
from .features import encode
from .train import predict_xgb, train_models

ML_ROOT = Path(__file__).resolve().parents[2]


def run(shots_path: str, scope: str, reports_dir: Path, exports_dir: Path) -> dict:
    raw = load_shots(shots_path)
    train_all, valid_all, test_all = split_by_match(raw)
    pen_rate = penalty_rate(train_all)
    n_pens = int(train_all["is_penalty"].sum())
    train, valid, test = (open_play_and_set_pieces(d) for d in (train_all, valid_all, test_all))

    trained = train_models(train, valid)
    x_test = encode(test, trained.spec)
    y = test["is_goal"].to_numpy().astype(int)
    preds = {
        "logistic_regression": trained.lr.predict(x_test),
        "xgboost": predict_xgb(trained.xgb, x_test),
        "statsbomb_xg": test["xg_statsbomb"].to_numpy(dtype=float),
    }
    result = evaluate_all(y, preds)
    own = {k: result["models"][k]["metrics"]["log_loss"] for k in ("logistic_regression", "xgboost")}
    winner = "xgb" if own["xgboost"] < own["logistic_regression"] else "lr"

    context = {
        "scope": scope,
        "n_train": len(train), "n_valid": len(valid), "n_test": len(test),
        "m_train": int(train_all["match_id"].nunique()),
        "m_valid": int(valid_all["match_id"].nunique()),
        "m_test": int(test_all["match_id"].nunique()),
        "penalty_rate": pen_rate, "n_penalties_train": n_pens,
        "winner": "xgboost" if winner == "xgb" else "logistic_regression",
    }
    reports_dir.mkdir(parents=True, exist_ok=True)
    plot_calibration(result, reports_dir / "calibration.png")
    (reports_dir / "xg_eval.md").write_text(render_markdown(result, context), encoding="utf-8")
    summary = {"context": context, "result": result, "xgb_params": trained.xgb_params}
    (reports_dir / "metrics.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    held_out = {k: result["models"][k]["metrics"] for k in result["models"]}
    manifest = write_exports(exports_dir, trained, winner, pen_rate, n_pens, scope, held_out)
    return {"manifest": manifest, "context": context, "metrics": held_out}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default=str(ML_ROOT.parent / "build" / "parquet" / "shots.parquet"))
    ap.add_argument("--scope", default="pl1516")
    ap.add_argument("--reports", default=str(ML_ROOT / "reports" / "xg"))
    ap.add_argument("--exports", default=str(ML_ROOT / "exports" / "xg"))
    a = ap.parse_args()
    out = run(a.shots, a.scope, Path(a.reports), Path(a.exports))
    print(json.dumps({"shipped": out["manifest"]["shipped_model_id"], "metrics": out["metrics"]}, indent=2))


if __name__ == "__main__":
    main()
