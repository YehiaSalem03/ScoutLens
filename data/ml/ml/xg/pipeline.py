"""The xG train / evaluate / export / card steps behind `python -m ml xg ...`.

Design position: the shipped models are fitted exactly as before (train on TRAIN, early-stop and
pick C on VALID, report on TEST), so the committed exports do not move. Everything added here
sits around that fit: a tuned XGBoost, grouped cross-validation, match-level bootstrap intervals,
paired differences, a learning curve and feature effects.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from ml.common.bootstrap import bootstrap_draws, paired_difference, percentile_interval, summarise_ci
from ml.common.config import ML_ROOT
from ml.common.evaluate import full_metrics, grouped_folds
from ml.common.learning_curve import learning_curve
from ml.common.plots import plot_learning_curve, plot_reliability
from ml.common.tracking import track_run

from .data import load_shots, open_play_and_set_pieces, penalty_rate, split_by_match
from .evaluate import evaluate_all
from .export import write_exports
from .features import encode
from .report import render_report
from .train import (
    TrainedXg,
    fit_lr,
    fit_lr_fixed,
    fit_xgb,
    fit_xgb_fixed,
    predict_xgb,
    standardised_coefficients,
    train_lr_v1,
    train_models,
)
from .tune import tune_xgb

CACHE_DIR = ML_ROOT / ".cache" / "xg"
BASELINE = "logistic_regression"
V1 = "logistic_regression_v1"
DIFF_METRICS = ("log_loss", "brier", "auc", "ece")


@dataclass
class XgData:
    raw: pd.DataFrame
    train_all: pd.DataFrame
    valid_all: pd.DataFrame
    test_all: pd.DataFrame
    train: pd.DataFrame
    valid: pd.DataFrame
    test: pd.DataFrame
    pen_rate: float
    n_pens: int


def load_data(shots_path: str | Path, cfg: dict[str, Any]) -> XgData:
    raw = load_shots(shots_path)
    train_all, valid_all, test_all = split_by_match(raw, cfg=cfg)
    train, valid, test = (open_play_and_set_pieces(d) for d in (train_all, valid_all, test_all))
    return XgData(
        raw,
        train_all,
        valid_all,
        test_all,
        train,
        valid,
        test,
        penalty_rate(train_all),
        int(train_all["is_penalty"].sum()),
    )


def _cache_key(data: XgData, cfg: dict[str, Any]) -> str:
    body = json.dumps({k: cfg[k] for k in ("split", "lr", "xgb", "features")}, sort_keys=True).encode()
    body += f"{len(data.raw)}:{int(data.raw['match_id'].sum())}:{int(data.raw['is_goal'].sum())}".encode()
    return hashlib.sha256(body).hexdigest()[:16]


def train(data: XgData, cfg: dict[str, Any], use_cache: bool = True) -> TrainedXg:
    """Fit the shipped LR and XGBoost; the fitted objects are cached so evaluate/export reuse them."""
    path = CACHE_DIR / f"trained-{_cache_key(data, cfg)}.joblib"
    if use_cache and path.exists():
        trained: TrainedXg = joblib.load(path)
        return trained
    trained = train_models(data.train, data.valid, cfg)
    if use_cache:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        joblib.dump(trained, path)
    return trained


def _xy(df: pd.DataFrame, spec: dict[str, Any]) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    return encode(df, spec), df["is_goal"].to_numpy().astype(int), df["match_id"].to_numpy()


def _sorted_ci_block(
    draws: dict[str, dict[str, np.ndarray]], preds: dict[str, np.ndarray], y: np.ndarray
) -> dict[str, Any]:
    point = {name: full_metrics(y, p) for name, p in preds.items()}
    return {"point": point, "ci": summarise_ci(draws, point)}


def _paired(
    draws: dict[str, dict[str, np.ndarray]], point: dict[str, dict[str, float]], names: list[str]
) -> list[dict[str, Any]]:
    rows = [
        paired_difference(draws, point, m, BASELINE, metric)
        for m in names
        if m not in (BASELINE, V1)
        for metric in DIFF_METRICS
    ]
    if V1 in names:
        # v2 minus v1 on the same resampled matches: did the shot flags help?
        rows += [paired_difference(draws, point, BASELINE, V1, metric) for metric in DIFF_METRICS]
    if "xgboost_tuned" in names and "xgboost" in names:
        rows += [paired_difference(draws, point, "xgboost_tuned", "xgboost", metric) for metric in DIFF_METRICS]
    return rows


def _cross_validate(
    data: XgData, trained: TrainedXg, tuned_params: dict[str, Any], cfg: dict[str, Any]
) -> dict[str, Any]:
    """Out-of-fold predictions over train+valid matches, one pooled bootstrap on them."""
    pool = pd.concat([data.train, data.valid])
    x, y, groups = _xy(pool, trained.spec)
    sb = pool["xg_statsbomb"].to_numpy(dtype=float)
    shipped_xgb = {k: v for k, v in trained.xgb_params.items() if k not in ("early_stopping_rounds", "best_iteration")}
    shipped_xgb["n_estimators"] = int(trained.xgb_params["best_iteration"]) + 1
    spec_v1, lr_v1 = train_lr_v1(data.train, data.valid, cfg)
    x_v1 = encode(pool, spec_v1)
    oof = {name: np.zeros(len(y)) for name in (BASELINE, V1, "xgboost", "xgboost_tuned")}
    fold_ll: dict[str, list[float]] = {name: [] for name in [*oof, "statsbomb_xg"]}
    for tr, te in grouped_folds(groups, cfg["cv"]["folds"], cfg["cv"]["seed"]):
        oof[BASELINE][te] = fit_lr_fixed(x[tr], y[tr], trained.lr.c, cfg["lr"]).predict(x[te])
        oof[V1][te] = fit_lr_fixed(x_v1[tr], y[tr], lr_v1.c, cfg["lr"]).predict(x_v1[te])
        oof["xgboost"][te] = predict_xgb(fit_xgb_fixed(x[tr], y[tr], shipped_xgb), x[te])
        oof["xgboost_tuned"][te] = predict_xgb(fit_xgb_fixed(x[tr], y[tr], tuned_params), x[te])
        for name in fold_ll:
            p = sb[te] if name == "statsbomb_xg" else oof[name][te]
            fold_ll[name].append(full_metrics(y[te], p)["log_loss"])
    preds = {**oof, "statsbomb_xg": sb}
    boot = cfg["bootstrap"]
    draws = bootstrap_draws(y, preds, groups, boot["n_boot"], boot["seed"] + 1)
    block = _sorted_ci_block(draws, preds, y)
    return {
        "folds": cfg["cv"]["folds"],
        "n_shots": int(len(y)),
        "n_matches": int(len(np.unique(groups))),
        "fold_log_loss": {k: {"mean": float(np.mean(v)), "sd": float(np.std(v, ddof=1))} for k, v in fold_ll.items()},
        **block,
        "paired": _paired(draws, block["point"], list(preds)),
    }


def _learning_curves(data: XgData, trained: TrainedXg, cfg: dict[str, Any]) -> dict[str, Any]:
    lc = cfg["learning_curve"]
    spec = trained.spec
    x_valid, y_valid, _ = _xy(data.valid, spec)
    x_test, y_test, _ = _xy(data.test, spec)

    def lr_fit_predict(subset: pd.DataFrame) -> np.ndarray:
        xs, ys, _ = _xy(subset, spec)
        return fit_lr(xs, ys, x_valid, y_valid, cfg["lr"]).predict(x_test)

    def xgb_fit_predict(subset: pd.DataFrame) -> np.ndarray:
        xs, ys, _ = _xy(subset, spec)
        model, _ = fit_xgb(xs, ys, x_valid, y_valid, cfg["xgb"])
        return predict_xgb(model, x_test)

    def score(p: np.ndarray) -> float:
        return full_metrics(y_test, p)["log_loss"]

    curves = {
        BASELINE: learning_curve(lr_fit_predict, score, data.train, lc["fractions"], lc["repeats"], lc["seed"]),
        "xgboost": learning_curve(xgb_fit_predict, score, data.train, lc["fractions"], lc["repeats"], lc["seed"]),
    }
    sb = full_metrics(y_test, data.test["xg_statsbomb"].to_numpy(dtype=float))["log_loss"]
    return {"curves": curves, "statsbomb_log_loss": sb, "metric": "log_loss", "held_out": "test matches"}


def _feature_effects(data: XgData, trained: TrainedXg, cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Log-odds change per one SD of each feature, with match-level bootstrap intervals."""
    x, y, groups = _xy(data.train, trained.spec)
    c = trained.lr.c
    point = standardised_coefficients(x, y, c, cfg["lr"])
    members = [np.flatnonzero(groups == g) for g in np.unique(groups)]
    rng = np.random.default_rng(cfg["bootstrap"]["seed"] + 2)
    reps = []
    for _ in range(cfg["bootstrap"]["coef_boot"]):
        pick = rng.integers(0, len(members), len(members))
        idx = np.concatenate([members[g] for g in pick])
        reps.append(standardised_coefficients(x[idx], y[idx], c, cfg["lr"]))
    stack = np.vstack(reps)
    rows = []
    for j, name in enumerate(trained.spec["feature_names"]):
        lo, hi = percentile_interval(stack[:, j])
        rows.append(
            {"feature": name, "coef_per_sd": float(point[j]), "lo": lo, "hi": hi, "odds_ratio": float(np.exp(point[j]))}
        )
    return rows


def evaluate(
    data: XgData, trained: TrainedXg, cfg: dict[str, Any], reports_dir: Path, log_tracking: bool = True
) -> dict[str, Any]:
    """Held-out metrics, tuned XGBoost, CV, intervals, paired differences, learning curves, plots, report."""
    spec = trained.spec
    x_test, y, groups = _xy(data.test, spec)
    pool = pd.concat([data.train, data.valid])
    x_pool, y_pool, g_pool = _xy(pool, spec)
    tuning = tune_xgb(x_pool, y_pool, g_pool, cfg)
    spec_v1, lr_v1 = train_lr_v1(data.train, data.valid, cfg)
    x_train, y_train, _ = _xy(data.train, spec)
    tuned_model = fit_xgb_fixed(x_train, y_train, tuning["params"])

    preds = {
        BASELINE: trained.lr.predict(x_test),
        "xgboost": predict_xgb(trained.xgb, x_test),
        "xgboost_tuned": predict_xgb(tuned_model, x_test),
        V1: lr_v1.predict(encode(data.test, spec_v1)),
        "statsbomb_xg": data.test["xg_statsbomb"].to_numpy(dtype=float),
    }
    v1_names = (BASELINE, "xgboost", "statsbomb_xg")
    result = evaluate_all(y, {k: preds[k] for k in v1_names}, cfg["calibration"]["bins"])
    own = {k: result["models"][k]["metrics"]["log_loss"] for k in (BASELINE, "xgboost")}
    winner = "xgb" if own["xgboost"] < own[BASELINE] else "lr"
    context = {
        "scope": cfg["data"]["scope"],
        "n_train": len(data.train),
        "n_valid": len(data.valid),
        "n_test": len(data.test),
        "m_train": int(data.train_all["match_id"].nunique()),
        "m_valid": int(data.valid_all["match_id"].nunique()),
        "m_test": int(data.test_all["match_id"].nunique()),
        "penalty_rate": data.pen_rate,
        "n_penalties_train": data.n_pens,
        "winner": "xgboost" if winner == "xgb" else BASELINE,
        "flags": cfg.get("features", {}).get("flags", []),
        "lr_v1_c": lr_v1.c,
    }

    boot = cfg["bootstrap"]
    draws = bootstrap_draws(y, preds, groups, boot["n_boot"], boot["seed"])
    block = _sorted_ci_block(draws, preds, y)
    extra_cal = evaluate_all(y, {k: preds[k] for k in ("xgboost_tuned", V1)}, cfg["calibration"]["bins"])
    harness: dict[str, Any] = {
        "held_out": {
            "n_shots": int(len(y)),
            "n_matches": int(len(np.unique(groups))),
            "n_boot": boot["n_boot"],
            **block,
            "calibration": {
                **{k: result["models"][k]["calibration"] for k in v1_names},
                **{k: extra_cal["models"][k]["calibration"] for k in ("xgboost_tuned", V1)},
            },
            "paired": _paired(draws, block["point"], list(preds)),
        },
        "tuning": {k: v for k, v in tuning.items()},
        "cv": _cross_validate(data, trained, tuning["params"], cfg),
        "learning_curve": _learning_curves(data, trained, cfg),
        "feature_effects": _feature_effects(data, trained, cfg),
    }

    reports_dir.mkdir(parents=True, exist_ok=True)
    plot_reliability(
        {k: {"calibration": harness["held_out"]["calibration"][k]} for k in harness["held_out"]["calibration"]},
        reports_dir / "calibration.png",
        "xG calibration, held-out matches",
        len(y),
    )
    plot_learning_curve(
        harness["learning_curve"]["curves"],
        reports_dir / "learning_curve.png",
        "xG learning curve (held-out log loss)",
        "Held-out log loss",
        {"statsbomb_xg (reference)": harness["learning_curve"]["statsbomb_log_loss"]},
    )
    summary: dict[str, Any] = {
        "context": context,
        "result": result,
        "xgb_params": trained.xgb_params,
        "harness": harness,
    }
    (reports_dir / "metrics.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    (reports_dir / "xg_eval.md").write_text(render_report(summary), encoding="utf-8")
    if log_tracking:
        _log(cfg, summary)
    return summary


def _log(cfg: dict[str, Any], summary: dict[str, Any]) -> None:
    held = summary["harness"]["held_out"]
    params = {
        **{f"xgb.{k}": v for k, v in summary["xgb_params"].items()},
        **{f"tuned.{k}": v for k, v in summary["harness"]["tuning"]["params"].items()},
    }
    with track_run("xg", f"evaluate-{cfg['data']['scope']}", params) as log:
        for name, m in held["point"].items():
            log({f"{name}.{k}": v for k, v in m.items()})
        log({"tuning.best_cv_log_loss": summary["harness"]["tuning"]["best_cv_log_loss"]})


def export(
    data: XgData,
    trained: TrainedXg,
    cfg: dict[str, Any],
    exports_dir: Path,
    held_out: dict[str, Any],
    winner: str | None = None,
) -> dict[str, Any]:
    """`winner` fixes the shipped family; by default the held-out log loss picks it."""
    if winner is None:
        winner = "xgb" if held_out["xgboost"]["log_loss"] < held_out[BASELINE]["log_loss"] else "lr"
    return write_exports(exports_dir, trained, winner, data.pen_rate, data.n_pens, cfg["data"]["scope"], held_out)


def held_out_from_report(reports_dir: Path) -> dict[str, Any]:
    summary = json.loads((reports_dir / "metrics.json").read_text(encoding="utf-8"))
    return {k: summary["result"]["models"][k]["metrics"] for k in summary["result"]["models"]}
