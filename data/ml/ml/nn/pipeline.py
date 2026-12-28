"""Benchmark the network against the boosted VAEP on the same labels and the same match folds. Aggregates only.

Design position: every model is scored out of fold, on the same actions, and the paired bootstrap resamples whole
matches once and scores all models on those resamples, so "network minus XGBoost" has an honest interval. The
decision rule is fixed before the run (configs/nn.yaml): the network ships only if that interval lies below zero
for BOTH targets.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from ml.common.bootstrap import bootstrap_draws, paired_difference, summarise_ci
from ml.common.evaluate import (
    calibration_table,
    core_metrics,
    expected_calibration_error,
    fast_brier,
    fast_ece,
    fast_log_loss,
)
from ml.vaep import pipeline as vaep
from ml.vaep.pipeline import TARGETS, VaepData

from .train import FittedNet, fit_net, predict

MODELS = ("prior", "logistic_regression", "xgboost", "neural", "blend")
BOOT_METRICS = {"log_loss": fast_log_loss, "brier": fast_brier, "ece": fast_ece}


@dataclass
class Benchmark:
    oof: dict[str, dict[str, np.ndarray]]  # target -> model -> out-of-fold probability
    nets: list[FittedNet]  # one per fold, both targets
    cost: list[dict[str, Any]] = field(default_factory=list)


def labels(data: VaepData) -> np.ndarray:
    return np.column_stack([data.y[t] for t in TARGETS]).astype(np.float32)


def cross_fit(data: VaepData, cfg: dict[str, Any], log: Any = None) -> Benchmark:
    k = cfg["folds"]["k"]
    n = len(data.x)
    y = labels(data)
    match_ids = data.actions["match_id"].to_numpy()
    oof = {t: {m: np.zeros(n) for m in MODELS} for t in TARGETS}
    nets: list[FittedNet] = []
    cost: list[dict[str, Any]] = []
    thin = max(1, n // cfg["lr"].get("max_rows", 150_000))
    for f in range(k):
        test = data.fold == f
        train = ~test
        t0 = time.perf_counter()
        for i, t in enumerate(TARGETS):
            oof[t]["prior"][test] = float(y[train, i].mean())
            xgb = vaep.make_xgb(cfg).fit(data.x[train], y[train, i])
            oof[t]["xgboost"][test] = xgb.predict_proba(data.x[test])[:, 1]
        xgb_seconds = time.perf_counter() - t0
        for i, t in enumerate(TARGETS):
            idx = np.flatnonzero(train)[::thin]
            lr = vaep.make_lr(cfg).fit(data.x[idx], y[idx, i])
            oof[t]["logistic_regression"][test] = lr.predict_proba(data.x[test])[:, 1]
        fitted = fit_net(data.x[train], y[train], match_ids[train], cfg, seed_offset=f)
        p = predict(fitted, data.x[test])
        for i, t in enumerate(TARGETS):
            oof[t]["neural"][test] = p[:, i]
            oof[t]["blend"][test] = 0.5 * (p[:, i] + oof[t]["xgboost"][test])
        nets.append(fitted)
        cost.append(
            {
                "fold": f,
                "xgboost_seconds": xgb_seconds,
                "neural_seconds": fitted.seconds,
                "neural_epochs": fitted.epochs,
                "neural_parameters": fitted.parameters,
                "neural_best_val_loss": fitted.best_val_loss,
            }
        )
        if log:
            log(
                {"neural_seconds": fitted.seconds, "neural_epochs": fitted.epochs, "xgboost_seconds": xgb_seconds},
                step=f,
            )
    return Benchmark(oof, nets, cost)


def evaluate_targets(data: VaepData, bench: Benchmark, cfg: dict[str, Any]) -> dict[str, Any]:
    groups = data.actions["match_id"].to_numpy()
    bins = cfg["calibration"]["bins"]
    out: dict[str, Any] = {}
    for t in TARGETS:
        y = data.y[t]
        preds = bench.oof[t]
        point = {m: {**core_metrics(y, p), "ece": expected_calibration_error(y, p, bins)} for m, p in preds.items()}
        draws = bootstrap_draws(y, preds, groups, cfg["bootstrap"]["n_boot"], cfg["bootstrap"]["seed"], BOOT_METRICS)
        paired = [paired_difference(draws, point, "neural", "xgboost", m) for m in ("log_loss", "brier", "ece")]
        paired += [paired_difference(draws, point, "neural", "logistic_regression", "log_loss")]
        paired += [paired_difference(draws, point, "blend", "xgboost", "log_loss")]
        out[t] = {
            "n_actions": int(len(y)),
            "base_rate": float(y.mean()),
            "point": point,
            "ci": summarise_ci(draws, point),
            "paired": paired,
            "calibration": {m: calibration_table(y, p, bins) for m, p in preds.items() if m in ("xgboost", "neural")},
            "per_fold": {
                m: [float(fast_log_loss(y[data.fold == f], preds[m][data.fold == f])) for f in range(cfg["folds"]["k"])]
                for m in ("xgboost", "neural")
            },
            "skill": {m: 1 - point[m]["log_loss"] / point["prior"]["log_loss"] for m in MODELS},
        }
    return out


def decide(targets: dict[str, Any]) -> dict[str, Any]:
    """Apply the rule as written: both paired intervals (neural minus XGBoost, log loss) must lie below zero."""
    rows = {
        t: next(
            p
            for p in targets[t]["paired"]
            if p["model"] == "neural" and p["baseline"] == "xgboost" and p["metric"] == "log_loss"
        )
        for t in targets
    }
    wins = all(r["hi"] < 0 for r in rows.values())
    worse = any(r["lo"] > 0 for r in rows.values())
    verdict = (
        "network ships"
        if wins
        else ("XGBoost ships: the network is worse" if worse else "XGBoost ships: no distinguishable difference")
    )
    return {"ship_network": bool(wins), "verdict": verdict, "differences": rows}


def learning_curves(data: VaepData, cfg: dict[str, Any]) -> dict[str, Any]:
    """Held-out log loss on one fold against the number of training matches, for both models, by target."""
    lc = cfg["learning_curve"]
    test = data.fold == lc["holdout_fold"]
    train_idx = np.flatnonzero(~test)
    match_ids = data.actions["match_id"].to_numpy()
    matches = np.sort(np.unique(match_ids[train_idx]))
    y = labels(data)
    out: dict[str, dict[str, list[dict[str, Any]]]] = {m: {t: [] for t in TARGETS} for m in ("xgboost", "neural")}
    for frac in lc["fractions"]:
        n_match = max(2, round(len(matches) * frac))
        reps = 1 if frac >= 1.0 else lc["repeats"]
        scores: dict[str, dict[str, list[float]]] = {m: {t: [] for t in TARGETS} for m in out}
        rows = 0
        for r in range(reps):
            rng = np.random.default_rng([lc["seed"], int(round(frac * 1000)), r])
            keep = set(rng.choice(matches, size=n_match, replace=False)) if frac < 1.0 else set(matches)
            rows_idx = train_idx[np.isin(match_ids[train_idx], list(keep))]
            rows = len(rows_idx)
            for i, t in enumerate(TARGETS):
                m = vaep.make_xgb(cfg).fit(data.x[rows_idx], y[rows_idx, i])
                scores["xgboost"][t].append(float(fast_log_loss(y[test, i], m.predict_proba(data.x[test])[:, 1])))
            fitted = fit_net(data.x[rows_idx], y[rows_idx], match_ids[rows_idx], cfg, seed_offset=100 + r)
            p = predict(fitted, data.x[test])
            for i, t in enumerate(TARGETS):
                scores["neural"][t].append(float(fast_log_loss(y[test, i], p[:, i])))
        for model in out:
            for t in TARGETS:
                v = scores[model][t]
                out[model][t].append(
                    {
                        "fraction": float(frac),
                        "n_matches": int(n_match),
                        "n_rows": int(rows),
                        "mean": float(np.mean(v)),
                        "sd": float(np.std(v, ddof=1)) if len(v) > 1 else 0.0,
                    }
                )
    return out


def cost_summary(cost: list[dict[str, Any]]) -> dict[str, Any]:
    frame = pd.DataFrame(cost)
    return {
        "per_fold": cost,
        "xgboost_seconds_mean": float(frame["xgboost_seconds"].mean()),
        "neural_seconds_mean": float(frame["neural_seconds"].mean()),
        "neural_epochs_mean": float(frame["neural_epochs"].mean()),
        "neural_parameters": int(frame["neural_parameters"].iloc[0]),
        "ratio": float(frame["neural_seconds"].mean() / max(frame["xgboost_seconds"].mean(), 1e-9)),
    }
