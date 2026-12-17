"""Cross-fit, evaluate and export VAEP. Aggregates only: nothing here writes an action or a player row.

Design position: the two classifiers (P(score), P(concede)) are fitted once per fold on four fifths of the
MATCHES and rate the matches of the fifth, so every action is valued by a model that never saw its match. The same
five models per target are exported and the pipeline picks the fold of each match with the same rule, so the values
in the product are out of fold too. Models are compared on the same folds and the same resampled matches.
"""
from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from ml.common.bootstrap import bootstrap_draws, paired_difference, summarise_ci
from ml.common.config import ML_ROOT
from ml.common.evaluate import (
    calibration_table,
    core_metrics,
    expected_calibration_error,
    fast_brier,
    fast_ece,
    fast_log_loss,
)
from ml.common.learning_curve import learning_curve

from .actions import ACTION_GROUPS, ACTION_TYPES, load_actions
from .features import build_features, fold_of
from .labels import action_values, make_labels, priors_from_labels

TARGETS = ("scores", "concedes")
MODELS = ("prior", "logistic_regression", "xgboost")
BOOT_METRICS = {"log_loss": fast_log_loss, "brier": fast_brier, "ece": fast_ece}


@dataclass
class VaepData:
    actions: pd.DataFrame
    x: np.ndarray                # float32 features
    y: dict[str, np.ndarray]     # target -> 0/1
    fold: np.ndarray
    priors: dict[str, float]


@dataclass
class CrossFit:
    oof: dict[str, dict[str, np.ndarray]]        # target -> model -> out-of-fold probability
    xgb: dict[str, list[XGBClassifier]]          # target -> one model per fold


def resolve(cfg: dict[str, Any], key: str) -> Path:
    return (ML_ROOT / cfg["data"][key]).resolve()


def prepare(actions: pd.DataFrame, cfg: dict[str, Any]) -> VaepData:
    """Features, labels and folds for ready-made actions (ordered by match, idx)."""
    actions = actions.sort_values(["match_id", "idx"], kind="stable").reset_index(drop=True)
    x = build_features(actions).astype(np.float32)
    scores, concedes = make_labels(actions, cfg["labels"]["horizon"])
    fold = np.asarray(fold_of(actions["match_id"].to_numpy(), cfg["folds"]["k"]))
    return VaepData(actions, x, {"scores": scores, "concedes": concedes}, fold, priors_from_labels(actions, scores))


def load_data(cfg: dict[str, Any]) -> VaepData:
    return prepare(load_actions(resolve(cfg, "events"), resolve(cfg, "shots")), cfg)


def make_xgb(cfg: dict[str, Any]) -> XGBClassifier:
    return XGBClassifier(objective="binary:logistic", eval_metric="logloss", **cfg["xgb"])


def make_lr(cfg: dict[str, Any]) -> Any:
    return make_pipeline(StandardScaler(), LogisticRegression(C=cfg["lr"]["c"], max_iter=cfg["lr"]["max_iter"]))


def cross_fit(data: VaepData, cfg: dict[str, Any]) -> CrossFit:
    """Five-fold, grouped by match through `fold`. LR is fitted on a thinned training set: it is a baseline."""
    k = cfg["folds"]["k"]
    n = len(data.x)
    oof = {t: {m: np.zeros(n) for m in MODELS} for t in TARGETS}
    models: dict[str, list[XGBClassifier]] = {t: [] for t in TARGETS}
    thin = max(1, n // cfg["lr"].get("max_rows", 150_000))
    for f in range(k):
        test = data.fold == f
        train = ~test
        for t in TARGETS:
            y = data.y[t]
            oof[t]["prior"][test] = float(y[train].mean())
            xgb = make_xgb(cfg).fit(data.x[train], y[train])
            models[t].append(xgb)
            oof[t]["xgboost"][test] = xgb.predict_proba(data.x[test])[:, 1]
            idx = np.flatnonzero(train)[::thin]
            lr = make_lr(cfg).fit(data.x[idx], y[idx])
            oof[t]["logistic_regression"][test] = lr.predict_proba(data.x[test])[:, 1]
    return CrossFit(oof, models)


def values_from(data: VaepData, p_score: np.ndarray, p_concede: np.ndarray, cfg: dict[str, Any]) -> pd.DataFrame:
    return action_values(data.actions, p_score, p_concede, data.priors, cfg["labels"]["same_phase_seconds"])


def evaluate_targets(data: VaepData, fit: CrossFit, cfg: dict[str, Any]) -> dict[str, Any]:
    """Out-of-fold metrics per target and model, cluster-bootstrap CIs, paired differences, per-fold spread."""
    groups = data.actions["match_id"].to_numpy()
    bins = cfg["calibration"]["bins"]
    out: dict[str, Any] = {}
    for t in TARGETS:
        y = data.y[t]
        preds = fit.oof[t]
        point = {m: {**core_metrics(y, p), "ece": expected_calibration_error(y, p, bins)} for m, p in preds.items()}
        draws = bootstrap_draws(y, preds, groups, cfg["bootstrap"]["n_boot"], cfg["bootstrap"]["seed"], BOOT_METRICS)
        paired = [
            paired_difference(draws, point, "xgboost", base, metric)
            for base in ("logistic_regression", "prior")
            for metric in ("log_loss", "brier", "ece")
        ]
        per_fold = [
            float(fast_log_loss(y[data.fold == f], preds["xgboost"][data.fold == f]))
            for f in range(cfg["folds"]["k"])
        ]
        out[t] = {
            "n_actions": int(len(y)),
            "base_rate": float(y.mean()),
            "point": point,
            "ci": summarise_ci(draws, point),
            "paired": paired,
            "calibration": {m: calibration_table(y, p, bins) for m, p in preds.items()},
            "xgb_log_loss_per_fold": per_fold,
            "skill": {m: 1 - point[m]["log_loss"] / point["prior"]["log_loss"] for m in MODELS},
        }
    return out


def learning_curves(data: VaepData, cfg: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Held-out log loss of the boosted model on one fold against the number of training matches."""
    lc = cfg["learning_curve"]
    test = data.fold == lc["holdout_fold"]
    train_idx = np.flatnonzero(~test)
    train_frame = pd.DataFrame({"match_id": data.actions["match_id"].to_numpy()[train_idx], "_row": train_idx})
    out: dict[str, list[dict[str, Any]]] = {}
    for t in TARGETS:
        y = data.y[t]

        def fit_predict(subset: pd.DataFrame, y: np.ndarray = y) -> np.ndarray:
            rows = subset["_row"].to_numpy()
            return make_xgb(cfg).fit(data.x[rows], y[rows]).predict_proba(data.x[test])[:, 1]

        def score(p: np.ndarray, y: np.ndarray = y) -> float:
            return float(fast_log_loss(y[test], p))

        out[t] = learning_curve(fit_predict, score, train_frame, lc["fractions"], lc["repeats"], lc["seed"])
    return out


def type_table(data: VaepData, values: pd.DataFrame) -> list[dict[str, Any]]:
    """Mean value per action type: aggregate rows, the sanity check that defending and shooting land where they should."""
    frame = pd.concat([data.actions[["type_id", "result"]], values], axis=1)
    rows = []
    for tid, name in enumerate(ACTION_TYPES):
        sub = frame[frame["type_id"] == tid]
        if sub.empty:
            continue
        rows.append(
            {
                "type": name,
                "group": next(g for g, names in ACTION_GROUPS.items() if name in names),
                "n": int(len(sub)),
                "success_rate": float((sub["result"] == 1).mean()),
                "mean_vaep": float(sub["vaep"].mean()),
                "mean_offensive": float(sub["offensive"].mean()),
                "mean_defensive": float(sub["defensive"].mean()),
            }
        )
    return rows


def team_validity(data: VaepData, values: pd.DataFrame, matches: pd.DataFrame, bootstrap_n: int, seed: int) -> dict[str, Any]:
    """Do team-match VAEP totals track the result? Pearson r with goal difference, interval from resampled matches."""
    a = data.actions[["match_id", "team_id"]].copy()
    a["vaep"] = values["vaep"].to_numpy()
    tm = a.groupby(["match_id", "team_id"], as_index=False)["vaep"].sum()
    m = matches.set_index("match_id")
    home = tm["team_id"].to_numpy() == m.loc[tm["match_id"], "home_team_id"].to_numpy()
    gd = np.where(
        home,
        m.loc[tm["match_id"], "home_score"].to_numpy() - m.loc[tm["match_id"], "away_score"].to_numpy(),
        m.loc[tm["match_id"], "away_score"].to_numpy() - m.loc[tm["match_id"], "home_score"].to_numpy(),
    ).astype(float)
    v = tm["vaep"].to_numpy()
    r = float(np.corrcoef(v, gd)[0, 1])
    ids = tm["match_id"].to_numpy()
    uniq = np.unique(ids)
    members = [np.flatnonzero(ids == u) for u in uniq]
    rng = np.random.default_rng(seed)
    draws = []
    for _ in range(bootstrap_n):
        idx = np.concatenate([members[i] for i in rng.integers(0, len(uniq), len(uniq))])
        draws.append(np.corrcoef(v[idx], gd[idx])[0, 1])
    lo, hi = np.nanpercentile(draws, [2.5, 97.5])
    return {"n_team_matches": int(len(tm)), "r_goal_difference": r, "lo": float(lo), "hi": float(hi)}


def copy_cfg_for_tests(cfg: Mapping[str, Any], **overrides: Any) -> dict[str, Any]:
    """A shallow-merged copy of a config (used by tests to shrink it)."""
    merged = {k: dict(v) if isinstance(v, dict) else v for k, v in cfg.items()}
    for key, value in overrides.items():
        merged[key] = {**merged.get(key, {}), **value}
    return merged
