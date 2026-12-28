"""xG pipeline tests on synthetic shots (no StatsBomb data)."""

import json
import math

import numpy as np
import pandas as pd
import pytest

from ml.common.onnx_run import onnx_probability as onnx_predict
from ml.xg.data import open_play_and_set_pieces, penalty_rate, split_by_match
from ml.xg.evaluate import calibration_table, metrics
from ml.xg.export import (
    PARITY_TOLERANCE,
    coefficients_payload,
    convert_to_onnx,
    parity_payload,
)
from ml.xg.features import build_spec, encode, feature_names, goal_angle, goal_distance
from ml.xg.synthetic import make_shots
from ml.xg.train import predict_xgb, train_models


@pytest.fixture(scope="module")
def trained_bundle():
    shots = make_shots(4000, seed=11, matches=120)
    train, valid, test = split_by_match(shots)
    return train_models(train, valid), test


def test_goal_distance_and_angle_hand_solved():
    # Penalty spot (108, 40): 12 yards from the goal centre; posts 4 yards either side.
    assert goal_distance(108, 40) == pytest.approx(12.0)
    assert goal_angle(108, 40) == pytest.approx(2 * math.atan(4 / 12))
    # Edge of the six-yard box, level with a post: tan = 8*6 / (36 + 16 - 16) -> atan(48/36)
    assert goal_angle(114, 36) == pytest.approx(math.atan2(48, 36 + 16 - 16))
    # Standing on the line outside the posts sees no goal mouth; between the posts sees pi.
    assert goal_angle(120, 60) == pytest.approx(0.0)
    assert goal_angle(120, 40) == pytest.approx(math.pi)


def test_encode_shape_nulls_and_one_hot():
    shots = pd.DataFrame(
        [
            dict(
                x=108,
                y=40,
                body_part="Head",
                shot_type="Free Kick",
                assist_type=None,
                first_time=True,
                under_pressure=False,
                defenders_in_cone=2.0,
                gk_distance=10.0,
                gk_off_line=1.0,
            ),
            dict(
                x=100,
                y=30,
                body_part=None,
                shot_type="Open Play",
                assist_type="Cross",
                first_time=False,
                under_pressure=True,
                defenders_in_cone=None,
                gk_distance=None,
                gk_off_line=None,
            ),
        ]
    )
    spec = build_spec(shots)
    m = encode(shots, spec)
    names = feature_names()
    assert m.shape == (2, len(names))
    col = {n: i for i, n in enumerate(names)}
    assert m[0, col["body_part=Head"]] == 1 and m[0, col["body_part=Right Foot"]] == 0
    assert m[0, col["shot_type=Free Kick"]] == 1
    assert m[0, col["assist_type=Cross"]] == 0 and m[1, col["assist_type=Cross"]] == 1
    # NULL body part is unknown: all-zero baseline, never a default foot (trap: absent body_part).
    assert m[1, [col[f"body_part={b}"] for b in ("Right Foot", "Left Foot", "Head", "Other")]].sum() == 0
    # Missing freeze frame -> flag set and imputed from the training median (row 0 is the only non-null).
    assert m[1, col["ff_missing"]] == 1 and m[0, col["ff_missing"]] == 0
    assert m[1, col["defenders_in_cone"]] == 2.0


def test_split_is_by_match_and_deterministic():
    shots = make_shots(3000, seed=3, matches=100)
    a = split_by_match(shots)
    b = split_by_match(shots)
    ids = [set(d["match_id"]) for d in a]
    assert not (ids[0] & ids[1]) and not (ids[0] & ids[2]) and not (ids[1] & ids[2])
    assert sum(len(d) for d in a) == len(shots)
    assert all(x.equals(y) for x, y in zip(a, b))
    assert 15 <= len(ids[2]) <= 25  # ~20% of 100 matches


def test_penalties_excluded_and_rate():
    shots = make_shots(200, seed=1)
    pens = shots.head(10).copy()
    pens["is_penalty"] = True
    pens["is_goal"] = [True] * 8 + [False] * 2
    both = pd.concat([shots, pens])
    assert penalty_rate(both) == pytest.approx(0.8)
    assert not open_play_and_set_pieces(both)["is_penalty"].any()


def test_metrics_and_calibration_hand_values():
    y = np.array([1, 0, 0, 0])
    p = np.array([0.5, 0.5, 0.25, 0.25])
    m = metrics(y, p)
    assert m["brier"] == pytest.approx((0.25 + 0.25 + 0.0625 + 0.0625) / 4)
    assert m["log_loss"] == pytest.approx(-(math.log(0.5) + math.log(0.5) + 2 * math.log(0.75)) / 4)
    cal = calibration_table(y, p, bins=2)
    assert [r["n"] for r in cal] == [2, 2]
    assert cal[1]["observed"] == pytest.approx(0.5)


def test_models_recover_signal_on_synthetic(trained_bundle):
    trained, test = trained_bundle
    x = encode(test, trained.spec)
    y = test["is_goal"].to_numpy().astype(int)
    for p in (trained.lr.predict(x), predict_xgb(trained.xgb, x)):
        assert metrics(y, p)["auc"] > 0.7
        assert abs(p.mean() - y.mean()) < 0.02  # calibrated in the large
    # Closer shots must score higher than distant ones with all else equal (LR is monotone here).
    near = pd.DataFrame(
        [
            dict(
                x=112,
                y=40,
                body_part="Right Foot",
                shot_type="Open Play",
                assist_type=None,
                first_time=False,
                under_pressure=False,
                defenders_in_cone=0.0,
                gk_distance=8.0,
                gk_off_line=1.0,
                one_on_one=False,
                follows_dribble=False,
                deflected=False,
            )
        ]
    )
    far = near.assign(x=85)
    assert trained.lr.predict(encode(near, trained.spec))[0] > trained.lr.predict(encode(far, trained.spec))[0]


def test_explanations_sum_to_the_shot_logit(trained_bundle):
    trained, test = trained_bundle
    payload = json.loads(json.dumps(coefficients_payload(trained, 0.78, 50, "synthetic")))
    names = payload["spec"]["feature_names"]
    w = np.array([payload["coefficients"][n] for n in names])
    means = np.array([payload["explain"]["means"][n] for n in names])
    x = encode(test, payload["spec"])
    contributions = (x - means) * w
    p = trained.lr.predict(x)
    assert np.max(np.abs(contributions.sum(axis=1) + payload["explain"]["base_logit"] - np.log(p / (1 - p)))) < 1e-9
    # The explanation is not part of the model id: it explains a model, it does not change one.
    assert payload["model_id"] == coefficients_payload(trained, 0.5, 1, "other")["model_id"]


def test_flags_are_features_and_recovered(trained_bundle):
    trained, _ = trained_bundle
    assert {"one_on_one", "follows_dribble", "deflected"} <= set(trained.spec["feature_names"])
    shots = make_shots(60000, seed=33, matches=400)
    spec = build_spec(shots.iloc[:48000], ["one_on_one", "deflected"])
    from ml.common.config import load_config
    from ml.xg.train import fit_lr_fixed

    lr = fit_lr_fixed(
        encode(shots.iloc[:48000], spec),
        shots.iloc[:48000]["is_goal"].to_numpy().astype(int),
        100.0,
        load_config("xg")["lr"],
    )
    w = dict(zip(spec["feature_names"], lr.coefficients))
    assert w["one_on_one"] == pytest.approx(0.9, abs=0.25)
    assert w["deflected"] == pytest.approx(-0.5, abs=0.35)


def test_coefficients_json_reproduces_lr(trained_bundle):
    trained, test = trained_bundle
    payload = json.loads(json.dumps(coefficients_payload(trained, 0.78, 50, "synthetic")))
    w = np.array([payload["coefficients"][n] for n in payload["spec"]["feature_names"]])
    x = encode(test, payload["spec"])
    z = x @ w + payload["intercept"]
    assert np.max(np.abs(1 / (1 + np.exp(-z)) - trained.lr.predict(x))) < 1e-12
    assert payload["penalty_xg"]["value"] == 0.78 and "provenance" in payload["penalty_xg"]


def test_onnx_matches_xgboost_within_tolerance(trained_bundle):
    trained, _ = trained_bundle
    onnx_bytes = convert_to_onnx(trained)
    payload = parity_payload(trained)
    shots = pd.DataFrame(payload["shots"])
    assert len(shots) == 500
    x = encode(shots, trained.spec)
    diff = np.max(np.abs(onnx_predict(onnx_bytes, x) - np.array(payload["xgb"])))
    assert diff < PARITY_TOLERANCE
