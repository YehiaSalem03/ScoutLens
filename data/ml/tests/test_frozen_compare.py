"""The frozen-against-full comparison: which rows it scores, and that it scores them correctly."""

import numpy as np
import pandas as pd
import pytest

from ml.common.config import ML_ROOT, load_config
from ml.frozen.compare import FROZEN, FULL, compare_xg, predict_logistic, read_json, score_pair, unseen_shots
from ml.xg.data import split_by_match
from ml.xg.synthetic import make_shots

FREEZE = "2016-01-01"


def dated(shots: pd.DataFrame) -> pd.DataFrame:
    ids = np.sort(shots["match_id"].unique())
    days = ["2015-12-31" if i % 2 else FREEZE for i in range(len(ids))]
    return pd.DataFrame({"match_id": ids, "match_date": days})


def test_scores_only_matches_neither_version_was_trained_on():
    shots = make_shots(1200, seed=5)
    matches = dated(shots)
    unseen = unseen_shots(shots, matches, FREEZE)
    train, valid, test = split_by_match(shots, cfg=load_config("xg"))
    ids = set(unseen["match_id"])
    assert ids and ids < set(test["match_id"])
    assert not ids & (set(train["match_id"]) | set(valid["match_id"]))
    assert set(matches.set_index("match_id").loc[sorted(ids), "match_date"]) == {FREEZE}


def test_exported_logistic_reproduces_the_parity_fixture():
    model = read_json(ML_ROOT / "exports" / "xg" / "coefficients.json")
    parity = read_json(ML_ROOT / "exports" / "xg" / "parity.json")
    from ml.xg.features import encode

    shots = pd.DataFrame(parity["shots"])
    assert np.abs(predict_logistic(model, encode(shots, model["spec"])) - np.asarray(parity["lr"])).max() < 1e-9


def test_a_worse_model_shows_a_positive_log_loss_difference():
    rng = np.random.default_rng(1)
    p = rng.uniform(0.05, 0.6, 3000)
    y = (rng.random(3000) < p).astype(int)
    groups = np.repeat(np.arange(100), 30)
    out = score_pair(y, {FROZEN: np.full(3000, 0.05), FULL: p}, groups, 200, 3)
    diff = next(d for d in out["frozen_minus_full"] if d["metric"] == "log_loss")
    assert diff["estimate"] > 0 and diff["excludes_zero"]
    assert out["n_matches"] == 100 and out["n_rows"] == 3000


def test_identical_models_differ_by_nothing():
    shots = make_shots(800, seed=6)
    folder = ML_ROOT / "exports"
    out = compare_xg(shots, {FROZEN: folder, FULL: folder})
    assert all(d["estimate"] == 0 and not d["excludes_zero"] for d in out["frozen_minus_full"])
    assert out["n_rows"] == int((~shots["is_penalty"]).sum())


def test_refuses_an_xg_family_it_cannot_apply(tmp_path):
    (tmp_path / "xg").mkdir()
    (tmp_path / "xg" / "manifest.json").write_text('{"winner": "xgb"}', encoding="utf-8")
    with pytest.raises(ValueError, match="frozen xG model is xgb"):
        compare_xg(make_shots(50), {FROZEN: tmp_path})
