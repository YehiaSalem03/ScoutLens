"""Fit the logistic-regression baseline and the XGBoost model on a match-level split.

Design position: both models are trained on TRAIN only and reported on the held-out TEST
matches; the exported models are those same fitted objects (no refit on all data), so the
numbers in the eval report describe exactly what ships. Hyperparameters are chosen on the
validation matches, never on test.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from .features import build_spec, encode

LR_C_GRID = [0.01, 0.03, 0.1, 0.3, 1.0, 3.0]
RANDOM_STATE = 42


@dataclass
class LrModel:
    """Logistic regression with the scaler folded into raw-feature coefficients."""

    intercept: float
    coefficients: np.ndarray
    c: float

    def predict(self, x: np.ndarray) -> np.ndarray:
        z = x @ self.coefficients + self.intercept
        return 1.0 / (1.0 + np.exp(-z))


@dataclass
class TrainedXg:
    spec: dict[str, Any]
    lr: LrModel
    xgb: XGBClassifier
    xgb_params: dict[str, Any] = field(default_factory=dict)


def fit_lr(x_train: np.ndarray, y_train: np.ndarray, x_valid: np.ndarray, y_valid: np.ndarray) -> LrModel:
    scaler = StandardScaler().fit(x_train)
    xs_train = scaler.transform(x_train)
    xs_valid = scaler.transform(x_valid)
    best: tuple[float, float, LogisticRegression] | None = None
    for c in LR_C_GRID:
        clf = LogisticRegression(C=c, max_iter=2000, random_state=RANDOM_STATE).fit(xs_train, y_train)
        loss = log_loss(y_valid, clf.predict_proba(xs_valid)[:, 1])
        if best is None or loss < best[0]:
            best = (loss, c, clf)
    assert best is not None
    _, c, clf = best
    # Fold standardisation into the coefficients so the TS evaluator needs no scaler:
    # w.(x-mu)/sd + b  ==  (w/sd).x + (b - sum(w*mu/sd)).
    scale = np.where(scaler.scale_ == 0, 1.0, scaler.scale_)
    w = clf.coef_[0] / scale
    b = float(clf.intercept_[0] - np.sum(clf.coef_[0] * scaler.mean_ / scale))
    return LrModel(intercept=b, coefficients=w, c=c)


def fit_xgb(x_train: np.ndarray, y_train: np.ndarray, x_valid: np.ndarray, y_valid: np.ndarray) -> tuple[XGBClassifier, dict[str, Any]]:
    params: dict[str, Any] = {
        "n_estimators": 600,
        "learning_rate": 0.03,
        "max_depth": 3,
        "min_child_weight": 5,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "reg_lambda": 5.0,
        "eval_metric": "logloss",
        "early_stopping_rounds": 40,
        "random_state": RANDOM_STATE,
        "n_jobs": 1,  # one thread keeps the fit bit-for-bit repeatable
        "tree_method": "hist",
    }
    model = XGBClassifier(**params)
    model.fit(
        x_train.astype(np.float32),
        y_train,
        eval_set=[(x_valid.astype(np.float32), y_valid)],
        verbose=False,
    )
    best_iteration = int(model.best_iteration)
    # Refit with exactly the useful trees and no early stopping. The ONNX converter dumps every
    # tree in the booster, so exporting the early-stopped model would add the post-optimum trees
    # and the Node scores would no longer equal predict_proba (found by the parity test).
    final_params = {k: v for k, v in params.items() if k != "early_stopping_rounds"}
    final_params["n_estimators"] = best_iteration + 1
    final = XGBClassifier(**final_params)
    final.fit(x_train.astype(np.float32), y_train, verbose=False)
    params["best_iteration"] = best_iteration
    return final, params


def train_models(train: pd.DataFrame, valid: pd.DataFrame) -> TrainedXg:
    spec = build_spec(train)
    x_train, x_valid = encode(train, spec), encode(valid, spec)
    y_train = train["is_goal"].to_numpy().astype(int)
    y_valid = valid["is_goal"].to_numpy().astype(int)
    lr = fit_lr(x_train, y_train, x_valid, y_valid)
    xgb, params = fit_xgb(x_train, y_train, x_valid, y_valid)
    return TrainedXg(spec=spec, lr=lr, xgb=xgb, xgb_params=params)


def predict_xgb(model: XGBClassifier, x: np.ndarray) -> np.ndarray:
    return model.predict_proba(x.astype(np.float32))[:, 1]
