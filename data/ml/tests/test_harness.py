"""The shared evaluation harness: folds, bootstrap, calibration, learning curve, cards, tracking."""

import math

import numpy as np
import pandas as pd
import pytest

from ml.common.bootstrap import bootstrap_draws, paired_difference, percentile_interval, summarise_ci
from ml.common.cards import fmt_ci, render_model_card
from ml.common.config import load_config
from ml.common.evaluate import (
    calibration_table,
    expected_calibration_error,
    fast_auc,
    fast_log_loss,
    full_metrics,
    grouped_folds,
    wilson_interval,
)
from ml.common.learning_curve import learning_curve
from ml.common.tracking import track_run


def test_grouped_folds_are_disjoint_cover_everything_and_repeat():
    groups = np.repeat(np.arange(30), 7)
    folds = grouped_folds(groups, 5, seed=1)
    assert [len(te) for _, te in folds] == [42] * 5
    for tr, te in folds:
        assert not set(groups[tr]) & set(groups[te])
        assert len(tr) + len(te) == len(groups)
    assert sorted(np.concatenate([te for _, te in folds])) == list(range(len(groups)))
    again = grouped_folds(groups, 5, seed=1)
    assert all(np.array_equal(a[1], b[1]) for a, b in zip(folds, again))
    assert not all(np.array_equal(a[1], b[1]) for a, b in zip(folds, grouped_folds(groups, 5, seed=2)))


def test_grouped_folds_reject_too_many_folds():
    with pytest.raises(ValueError):
        grouped_folds(np.array([1, 1, 2, 2]), 3, seed=0)


def test_ece_hand_value_and_perfect_calibration():
    y = np.array([0, 0, 1, 1])
    p = np.array([0.1, 0.1, 0.9, 0.9])
    # two bins: |0.1 - 0| and |0.9 - 1| -> 0.1
    assert expected_calibration_error(y, p, bins=2) == pytest.approx(0.1)
    assert expected_calibration_error(y, np.array([0.0, 0.0, 1.0, 1.0]), bins=2) == pytest.approx(0.0)


def test_wilson_interval_contains_estimate_and_stays_in_unit_range():
    lo, hi = wilson_interval(0, 20)
    assert lo == 0.0 and 0 < hi < 0.2
    lo, hi = wilson_interval(10, 20)
    assert lo < 0.5 < hi
    assert math.isnan(wilson_interval(0, 0)[0])
    row = calibration_table(np.array([0, 1, 0, 1]), np.array([0.2, 0.8, 0.3, 0.7]), bins=2)[0]
    assert row["lo"] <= row["observed"] <= row["hi"]


def test_fast_metrics_match_sklearn():
    rng = np.random.default_rng(0)
    p = rng.uniform(0.01, 0.6, 500)
    y = (rng.random(500) < p).astype(int)
    m = full_metrics(y, p)
    assert fast_log_loss(y, p) == pytest.approx(m["log_loss"], abs=1e-9)
    assert fast_auc(y, p) == pytest.approx(m["auc"], abs=1e-9)
    assert math.isnan(fast_auc(np.zeros(5), np.linspace(0, 1, 5)))


def _scored_matches(seed=0, n_matches=60, per_match=25):
    rng = np.random.default_rng(seed)
    groups = np.repeat(np.arange(n_matches), per_match)
    true_p = rng.uniform(0.03, 0.4, len(groups))
    y = (rng.random(len(groups)) < true_p).astype(int)
    return y, true_p, groups, rng


def test_bootstrap_interval_covers_the_estimate_and_is_reproducible():
    y, p, groups, _ = _scored_matches()
    a = bootstrap_draws(y, {"m": p}, groups, 200, seed=5)
    b = bootstrap_draws(y, {"m": p}, groups, 200, seed=5)
    assert np.array_equal(a["m"]["log_loss"], b["m"]["log_loss"])
    ci = summarise_ci(a, {"m": full_metrics(y, p)})["m"]["log_loss"]
    assert ci["lo"] < ci["estimate"] < ci["hi"]


def test_paired_difference_is_zero_for_identical_models_and_detects_a_better_one():
    y, p, groups, rng = _scored_matches(n_matches=80, per_match=40)
    noise = np.clip(p + rng.normal(0, 0.15, len(p)), 0.01, 0.99)
    preds = {"same_a": p, "same_b": p.copy(), "good": p, "bad": noise}
    draws = bootstrap_draws(y, preds, groups, 300, seed=1)
    point = {k: full_metrics(y, v) for k, v in preds.items()}
    same = paired_difference(draws, point, "same_b", "same_a", "log_loss")
    assert same["estimate"] == 0 and same["lo"] == 0 and same["hi"] == 0 and not same["excludes_zero"]
    better = paired_difference(draws, point, "good", "bad", "log_loss")
    assert better["estimate"] < 0 and better["hi"] < 0 and better["excludes_zero"]


def test_cluster_bootstrap_is_wider_than_a_row_bootstrap_when_matches_are_correlated():
    rng = np.random.default_rng(3)
    n_matches, per = 60, 30
    groups = np.repeat(np.arange(n_matches), per)
    match_effect = np.repeat(rng.normal(0, 1.2, n_matches), per)
    p = np.full(len(groups), 0.2)
    y = (rng.random(len(groups)) < 1 / (1 + np.exp(-(-1.4 + match_effect)))).astype(int)
    cluster = bootstrap_draws(y, {"m": p}, groups, 400, seed=2)["m"]["log_loss"]
    row = bootstrap_draws(y, {"m": p}, np.arange(len(y)), 400, seed=2)["m"]["log_loss"]
    assert np.subtract(*percentile_interval(cluster)[::-1]) > np.subtract(*percentile_interval(row)[::-1])


def test_learning_curve_uses_growing_match_subsets():
    df = pd.DataFrame({"match_id": np.repeat(np.arange(40), 5), "v": 1.0})
    seen = []

    def fit_predict(subset):
        seen.append(subset["match_id"].nunique())
        return np.array([len(subset)], dtype=float)

    rows = learning_curve(fit_predict, lambda p: float(p[0]), df, [0.25, 0.5, 1.0], repeats=3, seed=1)
    assert [r["n_matches"] for r in rows] == [10, 20, 40]
    assert [r["mean"] for r in rows] == [50.0, 100.0, 200.0]
    assert seen == [10] * 3 + [20] * 3 + [40]


def test_config_loads_and_missing_file_fails():
    cfg = load_config("xg")
    assert cfg["split"]["seed"] == 20240607
    assert cfg["xgb"]["early_stopping_rounds"] == 40
    with pytest.raises(FileNotFoundError):
        load_config("nope")


def test_model_card_renders_every_section():
    card = {
        "title": "demo",
        "summary": "S.",
        "details": ["d"],
        "intended_use": ["u"],
        "data": ["x"],
        "tables": [
            {"heading": "T", "header": ["a", "b"], "rows": [[1, fmt_ci({"estimate": 0.1, "lo": 0.05, "hi": 0.15})]]}
        ],
        "limitations": ["l"],
        "licence": ["no rows"],
    }
    text = render_model_card(card)
    for needle in (
        "# Model card: demo",
        "## Model details",
        "0.1000 [0.0500, 0.1500]",
        "## Limitations",
        "## Licence and ethics",
    ):
        assert needle in text


def test_tracking_is_a_no_op_when_disabled(monkeypatch, tmp_path):
    monkeypatch.setenv("SCOUTLENS_NO_TRACKING", "1")
    with track_run("x", "r", {"a": 1}, store=tmp_path / "mlruns") as log:
        log({"m": 1.0})
    assert not (tmp_path / "mlruns").exists()


def test_tracking_writes_a_local_store_when_enabled(monkeypatch, tmp_path):
    pytest.importorskip("mlflow")
    monkeypatch.delenv("SCOUTLENS_NO_TRACKING", raising=False)
    with track_run("exp", "run1", {"a": 1}, store=tmp_path / "mlruns") as log:
        log({"log_loss": 0.25})
    assert any((tmp_path / "mlruns").rglob("log_loss"))
