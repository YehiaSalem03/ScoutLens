"""Fit the logistic-regression baseline and the XGBoost model on a match-level split.

Design position: both models are trained on TRAIN only and reported on the held-out TEST
matches; the exported models are those same fitted objects (no refit on all data), so the
numbers in the eval report describe exactly what ships. Hyperparameters are chosen on the
validation matches, never on test. Every setting lives in configs/xg.yaml.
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

from ml.common.config import load_config

from .features import build_spec, encode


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
    # Mean of each encoded feature over the training rows: the reference point for per-shot explanations.
    means: np.ndarray | None = None


def _fit_scaled_lr(
    x_train: np.ndarray, y_train: np.ndarray, c: float, lr_cfg: dict[str, Any]
) -> tuple[StandardScaler, LogisticRegression]:
    scaler = StandardScaler().fit(x_train)
    clf = LogisticRegression(C=c, max_iter=lr_cfg["max_iter"], random_state=lr_cfg["random_state"])
    return scaler, clf.fit(scaler.transform(x_train), y_train)


def _fold_scaler(scaler: StandardScaler, clf: LogisticRegression, c: float) -> LrModel:
    # Fold standardisation into the coefficients so the TS evaluator needs no scaler:
    # w.(x-mu)/sd + b  ==  (w/sd).x + (b - sum(w*mu/sd)).
    scale = np.where(scaler.scale_ == 0, 1.0, scaler.scale_)
    w = clf.coef_[0] / scale
    b = float(clf.intercept_[0] - np.sum(clf.coef_[0] * scaler.mean_ / scale))
    return LrModel(intercept=b, coefficients=w, c=c)


def fit_lr_fixed(x_train: np.ndarray, y_train: np.ndarray, c: float, lr_cfg: dict[str, Any]) -> LrModel:
    """The same LR as `fit_lr` with `c` already chosen (used inside cross-validation)."""
    scaler, clf = _fit_scaled_lr(x_train, y_train, c, lr_cfg)
    return _fold_scaler(scaler, clf, c)


def standardised_coefficients(x_train: np.ndarray, y_train: np.ndarray, c: float, lr_cfg: dict[str, Any]) -> np.ndarray:
    """Coefficients on standardised features: log-odds change per one SD of each feature."""
    _, clf = _fit_scaled_lr(x_train, y_train, c, lr_cfg)
    return np.asarray(clf.coef_[0])


def fit_lr(
    x_train: np.ndarray, y_train: np.ndarray, x_valid: np.ndarray, y_valid: np.ndarray, lr_cfg: dict[str, Any]
) -> LrModel:
    best: tuple[float, float] | None = None
    for c in lr_cfg["c_grid"]:
        scaler, clf = _fit_scaled_lr(x_train, y_train, c, lr_cfg)
        loss = log_loss(y_valid, clf.predict_proba(scaler.transform(x_valid))[:, 1])
        if best is None or loss < best[0]:
            best = (loss, c)
    assert best is not None
    return fit_lr_fixed(x_train, y_train, best[1], lr_cfg)


def fit_xgb_fixed(x_train: np.ndarray, y_train: np.ndarray, params: dict[str, Any]) -> XGBClassifier:
    """XGBoost with a fixed tree count (no early stopping); `params` must not hold early-stopping keys."""
    model = XGBClassifier(**params)
    model.fit(x_train.astype(np.float32), y_train, verbose=False)
    return model


def fit_xgb(
    x_train: np.ndarray, y_train: np.ndarray, x_valid: np.ndarray, y_valid: np.ndarray, xgb_cfg: dict[str, Any]
) -> tuple[XGBClassifier, dict[str, Any]]:
    params = dict(xgb_cfg)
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
    final = fit_xgb_fixed(x_train, y_train, final_params)
    params["best_iteration"] = best_iteration
    return final, params


def train_models(train: pd.DataFrame, valid: pd.DataFrame, cfg: dict[str, Any] | None = None) -> TrainedXg:
    cfg = cfg or load_config("xg")
    spec = build_spec(train, cfg.get("features", {}).get("flags", []))
    x_train, x_valid = encode(train, spec), encode(valid, spec)
    y_train = train["is_goal"].to_numpy().astype(int)
    y_valid = valid["is_goal"].to_numpy().astype(int)
    lr = fit_lr(x_train, y_train, x_valid, y_valid, cfg["lr"])
    xgb, params = fit_xgb(x_train, y_train, x_valid, y_valid, cfg["xgb"])
    return TrainedXg(spec=spec, lr=lr, xgb=xgb, xgb_params=params, means=x_train.mean(axis=0))


def train_lr_v1(train: pd.DataFrame, valid: pd.DataFrame, cfg: dict[str, Any]) -> tuple[dict[str, Any], LrModel]:
    """The v1 logistic regression (no shot flags), fitted exactly like the shipped one, for the v1 vs v2 comparison."""
    spec = build_spec(train, [])
    y_train = train["is_goal"].to_numpy().astype(int)
    y_valid = valid["is_goal"].to_numpy().astype(int)
    return spec, fit_lr(encode(train, spec), y_train, encode(valid, spec), y_valid, cfg["lr"])


def predict_xgb(model: XGBClassifier, x: np.ndarray) -> np.ndarray:
    return np.asarray(model.predict_proba(x.astype(np.float32))[:, 1])
