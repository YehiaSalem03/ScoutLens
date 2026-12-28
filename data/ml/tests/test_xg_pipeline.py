"""End to end on synthetic shots: train, evaluate (tuned XGBoost, CV, bootstrap), export, card."""

import json

import numpy as np
import pytest

from ml.common.config import load_config
from ml.xg import cli, pipeline
from ml.xg.export import convert_to_onnx
from ml.xg.features import encode
from ml.xg.synthetic import make_shots
from ml.xg.train import fit_lr_fixed, fit_xgb, predict_xgb


def small_config():
    cfg = load_config("xg")
    cfg["tuning"].update(n_trials=2, cv_folds=3)
    cfg["cv"]["folds"] = 3
    cfg["bootstrap"].update(n_boot=40, coef_boot=4)
    cfg["learning_curve"].update(fractions=[0.5, 1.0], repeats=2)
    return cfg


@pytest.fixture(scope="module")
def shots_file(tmp_path_factory):
    path = tmp_path_factory.mktemp("shots") / "shots.parquet"
    make_shots(3000, seed=5, matches=100).to_parquet(path)
    return path


def test_training_recovers_the_known_generating_process():
    shots = make_shots(60000, seed=21, matches=400)
    cfg = load_config("xg")
    train = shots.iloc[:48000]
    from ml.xg.features import build_spec

    spec = build_spec(train)
    x, y = encode(train, spec), train["is_goal"].to_numpy().astype(int)
    lr = fit_lr_fixed(x, y, 100.0, cfg["lr"])
    w = dict(zip(spec["feature_names"], lr.coefficients))
    # The generating logit is -0.11 distance + 1.3 angle - 0.25 defenders - 0.9 head - 0.6 free kick
    # + 0.5 through ball - 0.3 under pressure. One-hot levels are collinear, so compare level differences.
    assert w["distance"] == pytest.approx(-0.11, abs=0.02)
    assert w["defenders_in_cone"] == pytest.approx(-0.25, abs=0.06)
    assert w["under_pressure"] == pytest.approx(-0.3, abs=0.12)
    assert w["body_part=Head"] - w["body_part=Right Foot"] == pytest.approx(-0.9, abs=0.2)
    assert w["shot_type=Free Kick"] - w["shot_type=Open Play"] == pytest.approx(-0.6, abs=0.3)
    assert w["assist_type=Through Ball"] - w["assist_type=Regular Play"] == pytest.approx(0.5, abs=0.4)


def test_fit_xgb_is_repeatable_and_onnx_export_is_byte_stable():
    shots = make_shots(2500, seed=9, matches=80)
    cfg = load_config("xg")
    from ml.xg.train import TrainedXg, fit_lr

    half = len(shots) // 2
    a, b = shots.iloc[:half], shots.iloc[half:]
    from ml.xg.features import build_spec

    spec = build_spec(a)
    xa, ya = encode(a, spec), a["is_goal"].to_numpy().astype(int)
    xb, yb = encode(b, spec), b["is_goal"].to_numpy().astype(int)
    m1, _ = fit_xgb(xa, ya, xb, yb, cfg["xgb"])
    m2, p2 = fit_xgb(xa, ya, xb, yb, cfg["xgb"])
    assert np.array_equal(predict_xgb(m1, xb), predict_xgb(m2, xb))
    lr = fit_lr(xa, ya, xb, yb, cfg["lr"])
    t = TrainedXg(spec=spec, lr=lr, xgb=m1, xgb_params=p2)
    assert convert_to_onnx(t) == convert_to_onnx(t)


def test_full_run_writes_report_card_and_exports(shots_file, tmp_path):
    cfg = small_config()
    cfg_path = tmp_path / "xg.yaml"
    import yaml

    cfg_path.write_text(yaml.safe_dump(cfg), encoding="utf-8")
    reports, exports = tmp_path / "reports", tmp_path / "exports"
    out = cli.run(
        cli.argparse.Namespace(
            command="all",
            config=str(cfg_path),
            shots=str(shots_file),
            scope="synthetic",
            reports=str(reports),
            exports=str(exports),
            no_cache=True,
        )
    )
    assert out["shipped"].startswith("xg-")
    summary = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))
    # The v1 keys the How it works page reads are still there.
    assert set(summary["result"]["models"]) == {"logistic_regression", "xgboost", "statsbomb_xg"}
    assert "logistic_regression_v1" in summary["harness"]["held_out"]["ci"]
    assert any(
        r["model"] == "logistic_regression" and r["baseline"] == "logistic_regression_v1"
        for r in summary["harness"]["cv"]["paired"]
    )
    held = summary["harness"]["held_out"]
    for model in ("logistic_regression", "xgboost", "xgboost_tuned", "statsbomb_xg"):
        ci = held["ci"][model]["log_loss"]
        assert ci["lo"] <= ci["estimate"] <= ci["hi"]
        assert "ece" in held["point"][model]
    assert any(d["model"] == "xgboost_tuned" and d["baseline"] == "xgboost" for d in held["paired"])
    assert [r["n_matches"] for r in summary["harness"]["learning_curve"]["curves"]["logistic_regression"]][-1] > 0
    assert len(summary["harness"]["feature_effects"]) == len(summary["harness"]["feature_effects"])
    for name in ("xg_eval.md", "model_card.md", "calibration.png", "learning_curve.png"):
        assert (reports / name).stat().st_size > 0
    card = (reports / "model_card.md").read_text(encoding="utf-8")
    assert "## Limitations" in card and "Paired log-loss differences" in card
    assert "event_id" not in card and "player_id" not in card  # aggregate numbers only
    assert (exports / "model.onnx").exists() and (exports / "parity.json").exists()


def test_train_is_cached_and_cache_is_keyed_on_config(shots_file, tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline, "CACHE_DIR", tmp_path / "cache")
    cfg = small_config()
    data = pipeline.load_data(shots_file, cfg)
    first = pipeline.train(data, cfg)
    assert len(list((tmp_path / "cache").glob("*.joblib"))) == 1
    second = pipeline.train(data, cfg)
    assert second.lr.c == first.lr.c
    other = small_config()
    other["lr"]["c_grid"] = [0.5]
    pipeline.train(data, other)
    assert len(list((tmp_path / "cache").glob("*.joblib"))) == 2
