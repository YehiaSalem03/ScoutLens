"""VAEP: action mapping, features, labels, values, cross-fitting and the ONNX export, all on synthetic events."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from helpers import copy_cfg_for_tests

from ml.common.config import load_config
from ml.common.onnx_run import onnx_probability
from ml.vaep import pipeline
from ml.vaep.actions import ACTION_TYPES, OWN_GOAL, SUCCESS, TYPE_ID, events_to_actions
from ml.vaep.export import parity_matches, to_onnx
from ml.vaep.features import FEATURE_NAMES, build_features, fold_of, goal_for
from ml.vaep.labels import action_values, make_labels, priors_from_labels
from ml.vaep.synthetic import make_events


@pytest.fixture(scope="module")
def actions() -> pd.DataFrame:
    events, penalties = make_events(4, 160, seed=11)
    return events_to_actions(events, penalties)


def test_actions_are_ordered_and_typed(actions: pd.DataFrame) -> None:
    assert actions["type_id"].between(0, len(ACTION_TYPES) - 1).all()
    assert actions.groupby("match_id")["idx"].apply(lambda s: s.is_monotonic_increasing).all()
    assert set(actions["result"].unique()) <= {0, 1, 2}
    moves = actions[actions["type_id"] == TYPE_ID["pass"]]
    assert (moves["end_x"] != moves["x"]).any()


def test_events_that_are_not_actions_are_dropped() -> None:
    events, pen = make_events(1, 120, seed=5)
    actions = events_to_actions(events, pen)
    assert len(actions) < len(events)
    assert not events.loc[events["type"] == "Ball Receipt*", "event_id"].isin(actions["event_id"]).any()


def test_penalties_and_own_goals_are_mapped() -> None:
    events, pen = make_events(6, 200, seed=2)
    actions = events_to_actions(events, pen)
    assert (actions["type_id"] == TYPE_ID["shot_penalty"]).sum() == len(pen & set(actions["event_id"]))
    own = actions[actions["result"] == OWN_GOAL]
    assert (own["type_id"] == TYPE_ID["bad_touch"]).all()


def test_features_are_finite_and_match_the_names(actions: pd.DataFrame) -> None:
    x = build_features(actions)
    assert x.shape == (len(actions), len(FEATURE_NAMES))
    assert np.isfinite(x).all()
    first = actions.groupby("match_id").head(1).index
    # The first action of a match has no past: its three states are the same action.
    names = {n: i for i, n in enumerate(FEATURE_NAMES)}
    assert (x[first, names["a0_start_x"]] == x[first, names["a1_start_x"]]).all()
    assert (x[first, names["a1_same_team"]] == 1).all()


def test_previous_actions_are_mirrored_into_the_current_teams_frame() -> None:
    a = pd.DataFrame(
        {
            "match_id": [1, 1],
            "idx": [0, 1],
            "period": [1, 1],
            "time_s": [10, 12],
            "team_id": [5, 6],
            "player_id": [1, 2],
            "type_id": [0, 0],
            "result": [1, 1],
            "body": [0, 0],
            "x": [100.0, 30.0],
            "y": [20.0, 10.0],
            "end_x": [100.0, 30.0],
            "end_y": [20.0, 10.0],
            "event_id": ["a", "b"],
        }
    )
    x = build_features(a)
    names = {n: i for i, n in enumerate(FEATURE_NAMES)}
    # Row 1 belongs to team 6; the earlier action of team 5 at (100, 20) is (20, 60) for team 6.
    assert x[1, names["a1_start_x"]] == pytest.approx(20.0)
    assert x[1, names["a1_start_y"]] == pytest.approx(60.0)
    assert x[1, names["a1_same_team"]] == 0


def test_score_before_an_action_excludes_the_action() -> None:
    a = pd.DataFrame(
        {
            "match_id": [1] * 3,
            "idx": [0, 1, 2],
            "period": [1] * 3,
            "time_s": [5, 8, 9],
            "team_id": [5, 6, 5],
            "player_id": [1, 2, 3],
            "type_id": [TYPE_ID["shot"], TYPE_ID["bad_touch"], TYPE_ID["pass"]],
            "result": [SUCCESS, OWN_GOAL, SUCCESS],
            "body": [0] * 3,
            "x": [100.0] * 3,
            "y": [40.0] * 3,
            "end_x": [100.0] * 3,
            "end_y": [40.0] * 3,
            "event_id": ["a", "b", "c"],
        }
    )
    assert goal_for(a).tolist() == [5, 5, -1]  # team 6's own goal counts for team 5
    names = {n: i for i, n in enumerate(FEATURE_NAMES)}
    x = build_features(a)
    assert x[:, names["goals_team"]].tolist() == [0.0, 0.0, 2.0]
    assert x[:, names["goals_opponent"]].tolist() == [0.0, 1.0, 0.0]


def test_labels_look_forward_and_stop_at_the_period() -> None:
    a = pd.DataFrame(
        {
            "match_id": [1] * 4,
            "idx": range(4),
            "period": [1, 1, 1, 2],
            "time_s": [1, 2, 3, 2701],
            "team_id": [5, 5, 6, 5],
            "player_id": [1] * 4,
            "type_id": [0, 0, TYPE_ID["shot"], TYPE_ID["shot"]],
            "result": [1, 1, SUCCESS, SUCCESS],
            "body": [0] * 4,
            "x": [50.0] * 4,
            "y": [40.0] * 4,
            "end_x": [50.0] * 4,
            "end_y": [40.0] * 4,
            "event_id": list("abcd"),
        }
    )
    scores, concedes = make_labels(a, 10)
    # Team 5's first two actions precede team 6's goal; the second-half goal is another period.
    assert scores.tolist() == [0, 0, 1, 1]
    assert concedes.tolist() == [1, 1, 0, 0]


def test_values_reset_after_a_goal_and_use_the_priors() -> None:
    a = pd.DataFrame(
        {
            "match_id": [1] * 3,
            "idx": range(3),
            "period": [1] * 3,
            "time_s": [1, 2, 3],
            "team_id": [5, 5, 6],
            "player_id": [1] * 3,
            "type_id": [TYPE_ID["shot"], TYPE_ID["pass"], TYPE_ID["corner"]],
            "result": [SUCCESS] * 3,
            "body": [0] * 3,
            "x": [50.0] * 3,
            "y": [40.0] * 3,
            "end_x": [50.0] * 3,
            "end_y": [40.0] * 3,
            "event_id": list("abc"),
        }
    )
    v = action_values(a, np.array([0.9, 0.2, 0.1]), np.array([0.01, 0.02, 0.3]), {"penalty": 0.8, "corner": 0.05}, 10)
    assert v["offensive"].iloc[1] == pytest.approx(0.2)  # the previous action was a goal: nothing carries over
    assert v["offensive"].iloc[2] == pytest.approx(0.1 - 0.05)  # corner prior replaces the previous state
    assert v["vaep"].iloc[0] == pytest.approx(0.9 - 0.0 - 0.01)


def test_fold_rule_is_deterministic_and_spread() -> None:
    ids = np.arange(3754000, 3754380)
    folds = fold_of(ids, 5)
    assert (folds == fold_of(ids, 5)).all()
    assert set(np.unique(folds)) == set(range(5))
    assert np.bincount(folds).min() > 50
    assert fold_of(3754058, 5) == int(fold_of(np.array([3754058]), 5)[0])
    m = parity_matches(5)
    assert fold_of(m, 5) != fold_of(m + 1, 5)


@pytest.fixture(scope="module")
def tiny() -> tuple[pipeline.VaepData, pipeline.CrossFit, dict]:
    cfg = load_config("vaep")
    cfg = copy_cfg_for_tests(cfg, xgb={"n_estimators": 12, "max_depth": 3, "n_jobs": 1}, bootstrap={"n_boot": 20})
    events, pen = make_events(30, 180, seed=21)
    data = pipeline.prepare(events_to_actions(events, pen), cfg)
    return data, pipeline.cross_fit(data, cfg), cfg


def test_cross_fit_rates_every_action_out_of_fold(tiny) -> None:
    data, fit, cfg = tiny
    for t in pipeline.TARGETS:
        for name in pipeline.MODELS:
            p = fit.oof[t][name]
            assert p.shape == (len(data.actions),)
            assert ((p > 0) & (p < 1)).all()
        assert len(fit.xgb[t]) == cfg["folds"]["k"]
    # Each fold's rows are scored by the model that was trained without them: its prior differs from the global rate.
    base = fit.oof["scores"]["prior"]
    assert len(np.unique(base)) == cfg["folds"]["k"]


def test_evaluation_reports_intervals_and_skill(tiny) -> None:
    data, fit, cfg = tiny
    out = pipeline.evaluate_targets(data, fit, cfg)
    s = out["scores"]
    assert s["ci"]["xgboost"]["log_loss"]["lo"] <= s["ci"]["xgboost"]["log_loss"]["hi"]
    assert {p["baseline"] for p in s["paired"]} == {"logistic_regression", "prior"}
    assert s["skill"]["prior"] == pytest.approx(0.0)


def test_onnx_export_matches_the_xgboost_model(tiny) -> None:
    data, fit, _ = tiny
    model = fit.xgb["scores"][0]
    blob = to_onnx(model, "test")
    assert blob == to_onnx(model, "test")
    rows = data.x[:50]
    assert np.abs(onnx_probability(blob, rows) - model.predict_proba(rows)[:, 1]).max() < 1e-5


def test_priors_are_rates(actions: pd.DataFrame) -> None:
    scores, _ = make_labels(actions, 10)
    priors = priors_from_labels(actions, scores)
    assert 0.0 <= priors["penalty"] <= 1.0 and 0.0 <= priors["corner"] <= 1.0
