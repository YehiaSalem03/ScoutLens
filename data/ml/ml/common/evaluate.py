"""Metrics, calibration and grouped folds shared by every model.

Design position: every number a model card reports is built from these functions, so two models
are always scored the same way. Folds are grouped (by match): rows from one match share a game
state, so splitting them across train and test leaks and flatters the score.
"""
from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score

EPS = 1e-12
DEFAULT_BINS = 10

MetricFn = Callable[[np.ndarray, np.ndarray], float]


def core_metrics(y: np.ndarray, p: np.ndarray) -> dict[str, float]:
    """Log loss, Brier, AUC, mean prediction and base rate (the v1 report's columns)."""
    p = np.clip(p, EPS, 1 - EPS)
    return {
        "log_loss": float(log_loss(y, p)),
        "brier": float(brier_score_loss(y, p)),
        "auc": float(roc_auc_score(y, p)),
        "mean_pred": float(p.mean()),
        "goal_rate": float(np.mean(y)),
    }


def calibration_table(y: np.ndarray, p: np.ndarray, bins: int = DEFAULT_BINS) -> list[dict[str, float]]:
    """Equal-count bins by predicted probability: mean predicted vs observed rate, with Wilson 95% bounds."""
    order = np.argsort(p, kind="stable")
    rows = []
    for chunk in np.array_split(order, bins):
        if len(chunk) == 0:
            continue
        n = int(len(chunk))
        observed = float(y[chunk].mean())
        lo, hi = wilson_interval(observed * n, n)
        rows.append(
            {"n": n, "mean_pred": float(p[chunk].mean()), "observed": observed, "lo": lo, "hi": hi}
        )
    return rows


def wilson_interval(successes: float, n: int, z: float = 1.96) -> tuple[float, float]:
    """Wilson score interval for a proportion; stays inside [0, 1] for small counts."""
    if n == 0:
        return (float("nan"), float("nan"))
    phat = successes / n
    denom = 1 + z * z / n
    centre = (phat + z * z / (2 * n)) / denom
    half = z * np.sqrt(phat * (1 - phat) / n + z * z / (4 * n * n)) / denom
    return (float(max(0.0, centre - half)), float(min(1.0, centre + half)))


def expected_calibration_error(y: np.ndarray, p: np.ndarray, bins: int = DEFAULT_BINS) -> float:
    """Equal-count ECE: the bin-size-weighted mean of |mean predicted - observed rate|.

    It is biased upwards when goals are rare (about 9% of shots), so read it next to its interval.
    """
    order = np.argsort(p, kind="stable")
    total = 0.0
    for chunk in np.array_split(order, bins):
        if len(chunk):
            total += len(chunk) * abs(float(p[chunk].mean()) - float(y[chunk].mean()))
    return total / len(y)


def full_metrics(y: np.ndarray, p: np.ndarray, bins: int = DEFAULT_BINS) -> dict[str, float]:
    return {**core_metrics(y, p), "ece": expected_calibration_error(y, p, bins)}


def grouped_folds(groups: np.ndarray, k: int, seed: int) -> list[tuple[np.ndarray, np.ndarray]]:
    """K (train_idx, test_idx) pairs where no group appears on both sides; deterministic per seed.

    Groups are dealt out round-robin after a seeded shuffle, so fold sizes differ by at most one group.
    """
    uniq = np.sort(np.unique(groups))
    if k < 2 or k > len(uniq):
        raise ValueError(f"need 2 <= k <= number of groups ({len(uniq)}), got {k}")
    rng = np.random.default_rng(seed)
    order = rng.permutation(uniq)
    fold_of = {g: i % k for i, g in enumerate(order)}
    assigned = np.array([fold_of[g] for g in groups])
    all_idx = np.arange(len(groups))
    return [(all_idx[assigned != f], all_idx[assigned == f]) for f in range(k)]


def fast_log_loss(y: np.ndarray, p: np.ndarray) -> float:
    p = np.clip(p, EPS, 1 - EPS)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log1p(-p)))


def fast_brier(y: np.ndarray, p: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def fast_auc(y: np.ndarray, p: np.ndarray) -> float:
    """Rank-based AUC (Mann-Whitney); NaN when a resample has only one class."""
    from scipy.stats import rankdata

    n_pos = float(np.sum(y))
    n_neg = len(y) - n_pos
    if n_pos == 0 or n_neg == 0:
        return float("nan")
    ranks = rankdata(p)
    return float((ranks[y == 1].sum() - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg))


def fast_ece(y: np.ndarray, p: np.ndarray) -> float:
    return expected_calibration_error(y, p, DEFAULT_BINS)


BOOTSTRAP_METRICS: dict[str, MetricFn] = {
    "log_loss": fast_log_loss,
    "brier": fast_brier,
    "auc": fast_auc,
    "ece": fast_ece,
}


def evaluate_models(y: np.ndarray, preds: dict[str, np.ndarray], bins: int = DEFAULT_BINS) -> dict[str, Any]:
    return {
        "n_rows": int(len(y)),
        "models": {
            name: {"metrics": core_metrics(y, p), "calibration": calibration_table(y, p, bins)}
            for name, p in preds.items()
        },
    }
