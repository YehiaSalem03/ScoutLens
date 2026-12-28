"""Post-shot xG (xGOT): train, evaluate, export.

Design position: same discipline as xG. The split is by match (the SAME matches as the xG split,
so one model's test matches never train the other), hyperparameters are chosen on validation
matches, the shipped model is the fitted object (no refit), and every number has a match-level
cluster-bootstrap interval. The question the evaluation answers is "does knowing where the ball
went add information beyond the chance itself?", so the main comparison is placement features
against the same model without them.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from ml.common.bootstrap import bootstrap_draws, paired_difference, summarise_ci
from ml.common.config import load_config
from ml.common.evaluate import evaluate_models, full_metrics, grouped_folds
from ml.common.learning_curve import learning_curve
from ml.common.plots import plot_learning_curve, plot_reliability
from ml.common.tracking import track_run
from ml.xg.data import load_shots, split_by_match
from ml.xg.synthetic import make_shots
from ml.xg.train import LrModel, fit_lr, fit_lr_fixed

from .features import GOAL_HEIGHT_YARDS, build_xgot_spec, encode_xgot, on_target

SHIPPED = "xgot_lr"
CONTEXT = "context_only"
STATSBOMB = "statsbomb_recalibrated"
BASE = "base_rate"
DIFF_METRICS = ("log_loss", "brier", "auc", "ece")
PARITY_SHOTS = 500
PARITY_SEED = 20260102
PARITY_TOLERANCE = 1e-5


@dataclass
class XgotData:
    train: pd.DataFrame
    valid: pd.DataFrame
    test: pd.DataFrame
    n_shots_total: int
    n_on_target_total: int


@dataclass
class TrainedXgot:
    spec: dict[str, Any]
    lr: LrModel
    context: LrModel
    statsbomb: tuple[float, float]  # intercept, slope on logit(statsbomb xG)
    base_rate: float


def load_data(shots_path: str | Path, cfg: dict[str, Any]) -> XgotData:
    raw = load_shots(shots_path)
    xg_cfg = load_config("xg")
    parts = split_by_match(raw, cfg=xg_cfg)
    train, valid, test = (on_target(p, cfg["on_target"]) for p in parts)
    return XgotData(train, valid, test, len(raw), int(len(on_target(raw, cfg["on_target"]))))


def _y(df: pd.DataFrame) -> np.ndarray:
    return df["is_goal"].to_numpy().astype(int)


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def _fit_statsbomb(df: pd.DataFrame) -> tuple[float, float]:
    clf = LogisticRegression(C=1e6, max_iter=1000).fit(_logit(df["xg_statsbomb"].to_numpy(float))[:, None], _y(df))
    return float(clf.intercept_[0]), float(clf.coef_[0, 0])


def _predict_statsbomb(df: pd.DataFrame, params: tuple[float, float]) -> np.ndarray:
    z = params[0] + params[1] * _logit(df["xg_statsbomb"].to_numpy(float))
    return 1 / (1 + np.exp(-z))


def train(data: XgotData, cfg: dict[str, Any]) -> TrainedXgot:
    spec = build_xgot_spec(data.train, cfg["flags"])
    y_tr, y_va = _y(data.train), _y(data.valid)
    lr = fit_lr(encode_xgot(data.train, spec), y_tr, encode_xgot(data.valid, spec), y_va, cfg["lr"])
    context = fit_lr(encode_xgot(data.train, spec, False), y_tr, encode_xgot(data.valid, spec, False), y_va, cfg["lr"])
    return TrainedXgot(spec, lr, context, _fit_statsbomb(data.train), float(y_tr.mean()))


def predictions(data: XgotData, t: TrainedXgot, df: pd.DataFrame) -> dict[str, np.ndarray]:
    return {
        SHIPPED: t.lr.predict(encode_xgot(df, t.spec)),
        CONTEXT: t.context.predict(encode_xgot(df, t.spec, False)),
        STATSBOMB: _predict_statsbomb(df, t.statsbomb),
        BASE: np.full(len(df), t.base_rate),
    }


def _ci_block(draws: dict[str, dict[str, np.ndarray]], preds: dict[str, np.ndarray], y: np.ndarray) -> dict[str, Any]:
    point = {k: full_metrics(y, p) for k, p in preds.items()}
    return {"point": point, "ci": summarise_ci(draws, point)}


def _paired(draws: Any, point: Any) -> list[dict[str, Any]]:
    rows = [
        paired_difference(draws, point, SHIPPED, other, m) for other in (CONTEXT, STATSBOMB, BASE) for m in DIFF_METRICS
    ]
    return rows


def _cross_validate(data: XgotData, t: TrainedXgot, cfg: dict[str, Any]) -> dict[str, Any]:
    pool = pd.concat([data.train, data.valid])
    y, groups = _y(pool), pool["match_id"].to_numpy()
    x_full, x_ctx = encode_xgot(pool, t.spec), encode_xgot(pool, t.spec, False)
    oof = {k: np.zeros(len(y)) for k in (SHIPPED, CONTEXT, STATSBOMB, BASE)}
    for tr, te in grouped_folds(groups, cfg["cv"]["folds"], cfg["cv"]["seed"]):
        oof[SHIPPED][te] = fit_lr_fixed(x_full[tr], y[tr], t.lr.c, cfg["lr"]).predict(x_full[te])
        oof[CONTEXT][te] = fit_lr_fixed(x_ctx[tr], y[tr], t.context.c, cfg["lr"]).predict(x_ctx[te])
        oof[STATSBOMB][te] = _predict_statsbomb(pool.iloc[te], _fit_statsbomb(pool.iloc[tr]))
        oof[BASE][te] = y[tr].mean()
    boot = cfg["bootstrap"]
    draws = bootstrap_draws(y, oof, groups, boot["n_boot"], boot["seed"] + 1)
    block = _ci_block(draws, oof, y)
    return {
        "folds": cfg["cv"]["folds"],
        "n_shots": int(len(y)),
        "n_matches": int(len(np.unique(groups))),
        **block,
        "paired": _paired(draws, block["point"]),
    }


def _learning_curves(data: XgotData, t: TrainedXgot, cfg: dict[str, Any]) -> dict[str, Any]:
    lc = cfg["learning_curve"]
    x_va, y_va = encode_xgot(data.valid, t.spec), _y(data.valid)
    x_va_c = encode_xgot(data.valid, t.spec, False)
    x_te, x_te_c, y_te = encode_xgot(data.test, t.spec), encode_xgot(data.test, t.spec, False), _y(data.test)

    def fit_full(subset: pd.DataFrame) -> np.ndarray:
        return fit_lr(encode_xgot(subset, t.spec), _y(subset), x_va, y_va, cfg["lr"]).predict(x_te)

    def fit_ctx(subset: pd.DataFrame) -> np.ndarray:
        return fit_lr(encode_xgot(subset, t.spec, False), _y(subset), x_va_c, y_va, cfg["lr"]).predict(x_te_c)

    def score(p: np.ndarray) -> float:
        return full_metrics(y_te, p)["log_loss"]

    curves = {
        SHIPPED: learning_curve(fit_full, score, data.train, lc["fractions"], lc["repeats"], lc["seed"]),
        CONTEXT: learning_curve(fit_ctx, score, data.train, lc["fractions"], lc["repeats"], lc["seed"]),
    }
    return {"curves": curves, "metric": "log_loss", "held_out": "test matches"}


def _coefficient_table(t: TrainedXgot) -> list[dict[str, Any]]:
    names = t.spec["feature_names"]
    return [{"feature": n, "coefficient": float(w)} for n, w in zip(names, t.lr.coefficients)]


def evaluate(
    data: XgotData, t: TrainedXgot, cfg: dict[str, Any], reports_dir: Path, log_tracking: bool = True
) -> dict[str, Any]:
    preds = predictions(data, t, data.test)
    y, groups = _y(data.test), data.test["match_id"].to_numpy()
    boot = cfg["bootstrap"]
    draws = bootstrap_draws(y, preds, groups, boot["n_boot"], boot["seed"])
    block = _ci_block(draws, preds, y)
    result = evaluate_models(y, preds, cfg["calibration"]["bins"])
    harness: dict[str, Any] = {
        "held_out": {
            "n_shots": int(len(y)),
            "n_matches": int(len(np.unique(groups))),
            "n_boot": boot["n_boot"],
            **block,
            "calibration": {k: result["models"][k]["calibration"] for k in preds},
            "paired": _paired(draws, block["point"]),
        },
        "cv": _cross_validate(data, t, cfg),
        "learning_curve": _learning_curves(data, t, cfg),
        "coefficients": _coefficient_table(t),
    }
    context = {
        "scope": cfg["data"]["scope"],
        "n_train": len(data.train),
        "n_valid": len(data.valid),
        "n_test": len(data.test),
        "m_train": int(data.train["match_id"].nunique()),
        "m_valid": int(data.valid["match_id"].nunique()),
        "m_test": int(data.test["match_id"].nunique()),
        "n_shots_total": data.n_shots_total,
        "n_on_target_total": data.n_on_target_total,
        "base_rate": t.base_rate,
        "c": t.lr.c,
        "context_c": t.context.c,
        "flags": cfg["flags"],
        "on_target": cfg["on_target"],
        "end_z_max_goal": float(pd.concat([data.train, data.valid, data.test]).query("is_goal")["end_z"].max()),
        "goal_height_yards": GOAL_HEIGHT_YARDS,
    }
    reports_dir.mkdir(parents=True, exist_ok=True)
    plot_reliability(
        {k: {"calibration": harness["held_out"]["calibration"][k]} for k in (SHIPPED, CONTEXT, STATSBOMB)},
        reports_dir / "calibration.png",
        "xGOT calibration, held-out matches",
        len(y),
    )
    plot_learning_curve(
        harness["learning_curve"]["curves"],
        reports_dir / "learning_curve.png",
        "xGOT learning curve (held-out log loss)",
        "Held-out log loss",
    )
    summary = {"context": context, "harness": harness}
    (reports_dir / "metrics.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    if log_tracking:
        with track_run("xgot", f"evaluate-{cfg['data']['scope']}", {"c": t.lr.c, "flags": cfg["flags"]}) as log:
            for name, m in block["point"].items():
                log({f"{name}.{k}": v for k, v in m.items()})
    return summary


# ----- export -----


def _hash(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()[:8]


def model_id(lr: LrModel, spec: dict[str, Any]) -> str:
    body = json.dumps({"i": lr.intercept, "w": lr.coefficients.tolist(), "s": spec}, sort_keys=True).encode()
    return f"xgot-lr-{_hash(body)}"


def _json_ready(df: pd.DataFrame) -> list[dict[str, Any]]:
    return json.loads(df.astype(object).where(df.notna(), None).to_json(orient="records"))


def parity_payload(t: TrainedXgot) -> dict[str, Any]:
    shots = make_shots(4 * PARITY_SHOTS, seed=PARITY_SEED)
    shots = shots[shots["outcome"].isin(["Goal", "Saved"])].head(PARITY_SHOTS).reset_index(drop=True)
    cols = [
        "x",
        "y",
        "body_part",
        "shot_type",
        "assist_type",
        "first_time",
        "under_pressure",
        "defenders_in_cone",
        "gk_distance",
        "gk_off_line",
        "one_on_one",
        "follows_dribble",
        "deflected",
        "end_y",
        "end_z",
    ]
    return {
        "note": "Synthetic on-target shots (no StatsBomb data) with Python reference predictions.",
        "tolerance": PARITY_TOLERANCE,
        "shots": _json_ready(shots[cols]),
        "lr": t.lr.predict(encode_xgot(shots, t.spec)).tolist(),
    }


def export(
    data: XgotData, t: TrainedXgot, cfg: dict[str, Any], exports_dir: Path, held_out: dict[str, Any]
) -> dict[str, Any]:
    out = Path(exports_dir)
    out.mkdir(parents=True, exist_ok=True)
    mid = model_id(t.lr, t.spec)
    payload = {
        "model_id": mid,
        "kind": "logistic_regression",
        "spec": t.spec,
        "intercept": t.lr.intercept,
        "coefficients": dict(zip(t.spec["feature_names"], t.lr.coefficients.tolist())),
        "regularisation_c": t.lr.c,
        "applies_to": f"non-penalty shots with outcome in {cfg['on_target']} and a 3D end location",
        "units": "end_y and end_z are StatsBomb pitch yards (goal 8 yards wide, 2.67 high)",
    }
    (out / "coefficients.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    (out / "parity.json").write_text(json.dumps(parity_payload(t)) + "\n", encoding="utf-8")
    manifest = {"shipped_model_id": mid, "scope": cfg["data"]["scope"], "held_out": held_out}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def held_out_from_report(reports_dir: Path) -> dict[str, Any]:
    summary = json.loads((reports_dir / "metrics.json").read_text(encoding="utf-8"))
    return summary["harness"]["held_out"]["point"]
