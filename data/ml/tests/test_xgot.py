"""xGOT on synthetic shots (no StatsBomb data): placement carries signal, the export reproduces the model."""

import json

import numpy as np
import pandas as pd
import pytest
import yaml

from ml.common.config import load_config
from ml.xg.data import split_by_match
from ml.xg.synthetic import make_shots
from ml.xgot import cli, pipeline
from ml.xgot.features import PLACEMENT, encode_xgot, on_target


def small_config():
    cfg = load_config("xgot")
    cfg["cv"]["folds"] = 3
    cfg["bootstrap"].update(n_boot=40, coef_boot=4)
    cfg["learning_curve"].update(fractions=[0.5, 1.0], repeats=2)
    return cfg


@pytest.fixture(scope="module")
def shots_file(tmp_path_factory):
    path = tmp_path_factory.mktemp("xgot") / "shots.parquet"
    make_shots(9000, seed=5, matches=200).to_parquet(path)
    return path


@pytest.fixture(scope="module")
def bundle(shots_file):
    cfg = small_config()
    data = pipeline.load_data(shots_file, cfg)
    return cfg, data, pipeline.train(data, cfg)


def test_on_target_keeps_goals_and_saves_only():
    shots = make_shots(3000, seed=2)
    kept = on_target(shots, ["Goal", "Saved"])
    assert set(kept["outcome"]) == {"Goal", "Saved"}
    assert kept["end_y"].notna().all() and kept["end_z"].notna().all()


def test_placement_beats_context_alone(bundle):
    cfg, data, trained = bundle
    preds = pipeline.predictions(data, trained, data.test)
    y = data.test["is_goal"].to_numpy().astype(int)
    from ml.common.evaluate import full_metrics

    full = full_metrics(y, preds[pipeline.SHIPPED])
    ctx = full_metrics(y, preds[pipeline.CONTEXT])
    assert full["log_loss"] < ctx["log_loss"]
    assert full["auc"] > ctx["auc"]
    w = dict(zip(trained.spec["feature_names"], trained.lr.coefficients))
    assert w["dy"] > 0 or w["dy2"] > 0  # goals are placed toward the posts in the generating process


def test_export_reproduces_the_model_and_carries_units(bundle, tmp_path):
    cfg, data, trained = bundle
    manifest = pipeline.export(data, trained, cfg, tmp_path, {})
    payload = json.loads((tmp_path / "coefficients.json").read_text(encoding="utf-8"))
    parity = json.loads((tmp_path / "parity.json").read_text(encoding="utf-8"))
    assert manifest["shipped_model_id"] == payload["model_id"] and payload["model_id"].startswith("xgot-lr-")
    assert "yards" in payload["units"]
    shots = pd.DataFrame(parity["shots"])
    assert len(shots) == 500 and shots["end_z"].notna().all()
    x = encode_xgot(shots, payload["spec"])
    w = np.array([payload["coefficients"][n] for n in payload["spec"]["feature_names"]])
    p = 1 / (1 + np.exp(-(x @ w + payload["intercept"])))
    assert np.max(np.abs(p - np.array(parity["lr"]))) < parity["tolerance"]
    assert set(PLACEMENT) <= set(payload["spec"]["feature_names"])


def test_same_matches_as_the_xg_split(shots_file):
    raw = pd.read_parquet(shots_file)
    tr, va, te = split_by_match(raw, cfg=load_config("xg"))
    data = pipeline.load_data(shots_file, small_config())
    assert set(data.test["match_id"]) <= set(te["match_id"])
    assert not set(data.test["match_id"]) & set(data.train["match_id"])


def test_full_run_writes_report_and_card(shots_file, tmp_path):
    cfg_path = tmp_path / "xgot.yaml"
    cfg_path.write_text(yaml.safe_dump(small_config()), encoding="utf-8")
    out = cli.run(
        cli.argparse.Namespace(
            command="all",
            config=str(cfg_path),
            shots=str(shots_file),
            scope="synthetic",
            reports=str(tmp_path / "reports"),
            exports=str(tmp_path / "exports"),
        )
    )
    assert out["shipped"].startswith("xgot-lr-")
    card = (tmp_path / "reports" / "model_card.md").read_text(encoding="utf-8")
    assert "Limitations" in card and "Learning curve" in card
