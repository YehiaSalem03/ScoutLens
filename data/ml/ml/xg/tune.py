"""Optuna search for the tuned XGBoost, scored by grouped cross-validation.

Design position: the hand-set XGBoost in the v1 comparison was never tuned, so "logistic regression
beats XGBoost" could just mean "XGBoost was left at defaults". This search gives it a fair chance.
It sees TRAIN + VALID matches only; the held-out test matches are never touched, so the test
comparison stays unbiased. The CV score of the winning trial is optimistic (it was selected on
those folds) and the report says so.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import optuna
from sklearn.metrics import log_loss

from ml.common.evaluate import grouped_folds

from .train import fit_xgb_fixed, predict_xgb

FIXED_KEYS = ("eval_metric", "random_state", "n_jobs", "tree_method")


def fixed_params(xgb_cfg: dict[str, Any]) -> dict[str, Any]:
    """The settings the search does not vary."""
    return {k: xgb_cfg[k] for k in FIXED_KEYS if k in xgb_cfg}


def suggest_params(trial: optuna.Trial, space: dict[str, Any]) -> dict[str, Any]:
    return {
        "n_estimators": trial.suggest_int("n_estimators", *space["n_estimators"]),
        "learning_rate": trial.suggest_float("learning_rate", *space["learning_rate"], log=True),
        "max_depth": trial.suggest_int("max_depth", *space["max_depth"]),
        "min_child_weight": trial.suggest_float("min_child_weight", *space["min_child_weight"], log=True),
        "subsample": trial.suggest_float("subsample", *space["subsample"]),
        "colsample_bytree": trial.suggest_float("colsample_bytree", *space["colsample_bytree"]),
        "reg_lambda": trial.suggest_float("reg_lambda", *space["reg_lambda"], log=True),
    }


def cv_log_loss(
    x: np.ndarray, y: np.ndarray, groups: np.ndarray, params: dict[str, Any], folds: int, seed: int
) -> float:
    losses = []
    for tr, te in grouped_folds(groups, folds, seed):
        model = fit_xgb_fixed(x[tr], y[tr], params)
        losses.append(log_loss(y[te], np.clip(predict_xgb(model, x[te]), 1e-12, 1 - 1e-12)))
    return float(np.mean(losses))


def tune_xgb(x: np.ndarray, y: np.ndarray, groups: np.ndarray, cfg: dict[str, Any]) -> dict[str, Any]:
    """Run the study; returns the full fixed-count parameter set of the best trial and its CV score."""
    tcfg = cfg["tuning"]
    base = fixed_params(cfg["xgb"])
    optuna.logging.set_verbosity(optuna.logging.WARNING)

    def objective(trial: optuna.Trial) -> float:
        params = {**base, **suggest_params(trial, tcfg["space"])}
        return cv_log_loss(x, y, groups, params, tcfg["cv_folds"], tcfg["seed"])

    study = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=tcfg["seed"]))
    study.optimize(objective, n_trials=tcfg["n_trials"], n_jobs=1)
    best = {**base, **study.best_params}
    return {
        "params": best,
        "best_cv_log_loss": float(study.best_value),
        "n_trials": int(tcfg["n_trials"]),
        "cv_folds": int(tcfg["cv_folds"]),
    }
