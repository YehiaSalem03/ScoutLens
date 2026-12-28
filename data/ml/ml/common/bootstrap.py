"""Match-level cluster bootstrap and paired differences.

Design position: shots (or actions) in one match are not independent, so a plain row bootstrap
gives intervals that are too narrow. Here whole matches are resampled with replacement. Every
model is scored on the SAME resamples, which makes the difference between two models a paired
statistic: its interval says whether model B really beats model A, not whether their separate
intervals overlap.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np

from .evaluate import BOOTSTRAP_METRICS, MetricFn


def _group_indices(groups: np.ndarray) -> list[np.ndarray]:
    order = np.argsort(groups, kind="stable")
    sorted_groups = groups[order]
    cuts = np.flatnonzero(sorted_groups[1:] != sorted_groups[:-1]) + 1
    return list(np.split(order, cuts))


def bootstrap_draws(
    y: np.ndarray,
    preds: Mapping[str, np.ndarray],
    groups: np.ndarray,
    n_boot: int,
    seed: int,
    metrics: Mapping[str, MetricFn] | None = None,
) -> dict[str, dict[str, np.ndarray]]:
    """draws[model][metric] is an array of n_boot metric values over resampled groups."""
    fns = dict(metrics or BOOTSTRAP_METRICS)
    members = _group_indices(np.asarray(groups))
    rng = np.random.default_rng(seed)
    out = {m: {k: np.empty(n_boot) for k in fns} for m in preds}
    for b in range(n_boot):
        pick = rng.integers(0, len(members), len(members))
        idx = np.concatenate([members[g] for g in pick])
        yb = y[idx]
        for name, p in preds.items():
            pb = p[idx]
            for key, fn in fns.items():
                out[name][key][b] = fn(yb, pb)
    return out


def percentile_interval(draws: np.ndarray, level: float = 0.95) -> tuple[float, float]:
    tail = (1 - level) / 2 * 100
    lo, hi = np.nanpercentile(draws, [tail, 100 - tail])
    return float(lo), float(hi)


def summarise_ci(
    draws: Mapping[str, Mapping[str, np.ndarray]], point: Mapping[str, Mapping[str, float]]
) -> dict[str, dict[str, dict[str, float]]]:
    """{model: {metric: {estimate, lo, hi}}}; the estimate is the full-sample value, not the bootstrap mean."""
    out: dict[str, dict[str, dict[str, float]]] = {}
    for name, per_metric in draws.items():
        out[name] = {}
        for key, arr in per_metric.items():
            lo, hi = percentile_interval(arr)
            out[name][key] = {"estimate": float(point[name][key]), "lo": lo, "hi": hi}
    return out


def paired_difference(
    draws: Mapping[str, Mapping[str, np.ndarray]],
    point: Mapping[str, Mapping[str, float]],
    model: str,
    baseline: str,
    metric: str,
) -> dict[str, Any]:
    """model minus baseline on one metric, with a 95% interval from the shared resamples.

    `excludes_zero` is the plain answer to "is the difference real?". For log loss, brier and ece
    a negative difference means `model` is better; for auc a positive one does.
    """
    diff = draws[model][metric] - draws[baseline][metric]
    lo, hi = percentile_interval(diff)
    estimate = float(point[model][metric] - point[baseline][metric])
    return {
        "model": model,
        "baseline": baseline,
        "metric": metric,
        "estimate": estimate,
        "lo": lo,
        "hi": hi,
        "excludes_zero": bool(lo > 0 or hi < 0),
    }
