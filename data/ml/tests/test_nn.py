"""Neural action value on synthetic events: same folds as VAEP, deterministic training, ONNX parity, the decision rule.

Skipped when torch is absent (the optional `[dl]` group).
"""

from __future__ import annotations

import numpy as np
import pytest

pytest.importorskip("torch")

from helpers import copy_cfg_for_tests  # noqa: E402

from ml.common.config import load_config  # noqa: E402
from ml.nn import pipeline as nnp  # noqa: E402
from ml.nn.dataset import TOKEN_NAMES, Standardiser, to_tokens, validation_matches  # noqa: E402
from ml.nn.export import onnx_probability, to_onnx, write_exports  # noqa: E402
from ml.nn.train import fit_net, predict  # noqa: E402
from ml.vaep import pipeline as vaep  # noqa: E402
from ml.vaep.actions import events_to_actions  # noqa: E402
from ml.vaep.features import FEATURE_NAMES  # noqa: E402
from ml.vaep.synthetic import make_events  # noqa: E402


def tiny_cfg() -> dict:
    cfg = load_config("nn")
    cfg = copy_cfg_for_tests(
        cfg,
        xgb={"n_estimators": 10, "max_depth": 3, "n_jobs": 1},
        net={"d_model": 16, "heads": 2, "layers": 1, "ff": 24, "head_hidden": 16},
        train={"max_epochs": 3, "patience": 2, "batch_size": 512, "threads": 1},
        bootstrap={"n_boot": 20},
        learning_curve={"fractions": [0.5, 1.0], "repeats": 1},
    )
    return cfg


@pytest.fixture(scope="module")
def tiny() -> tuple[vaep.VaepData, dict]:
    cfg = tiny_cfg()
    events, pen = make_events(30, 180, seed=21)
    return vaep.prepare(events_to_actions(events, pen), cfg), cfg


def test_tokens_carry_exactly_the_boosted_features(tiny) -> None:
    data, _ = tiny
    z = Standardiser.fit(data.x).apply(data.x)
    tokens, context = to_tokens(z)
    assert tokens.shape == (len(z), 3, len(TOKEN_NAMES))
    assert context.shape == (len(z), 5)
    names = {n: i for i, n in enumerate(FEATURE_NAMES)}
    j = TOKEN_NAMES.index("start_x")
    assert np.allclose(tokens[:, 2, j], z[:, names["a2_start_x"]])
    # the current action has no same_team or time_delta: those token slots are the standardised zero
    assert (tokens[:, 0, TOKEN_NAMES.index("same_team")] == 0).all()
    assert np.allclose(context[:, 0], z[:, names["period"]])


def test_validation_matches_are_a_stable_subset() -> None:
    ids = np.arange(3754000, 3754380)
    v = validation_matches(ids, 10)
    assert (v == validation_matches(ids, 10)).all()
    assert 15 < v.sum() < 70


def test_training_is_deterministic(tiny) -> None:
    data, cfg = tiny
    y = nnp.labels(data)
    train = data.fold != 0
    ids = data.actions["match_id"].to_numpy()[train]
    a = fit_net(data.x[train], y[train], ids, cfg)
    b = fit_net(data.x[train], y[train], ids, cfg)
    pa, pb = predict(a, data.x[~train]), predict(b, data.x[~train])
    assert np.array_equal(pa, pb)
    assert pa.shape == (int((~train).sum()), 2)
    assert ((pa > 0) & (pa < 1)).all()
    assert a.epochs == b.epochs and a.parameters == b.parameters


def test_the_network_learns_something(tiny) -> None:
    data, cfg = tiny
    cfg = copy_cfg_for_tests(cfg, train={"max_epochs": 25, "patience": 25, "batch_size": 256, "lr": 0.005})
    y = nnp.labels(data)
    train = data.fold != 0
    fitted = fit_net(data.x[train], y[train], data.actions["match_id"].to_numpy()[train], cfg)
    p = predict(fitted, data.x[~train])
    base = float(y[train, 0].mean())
    ll_net = vaep.fast_log_loss(y[~train, 0], p[:, 0])
    ll_base = vaep.fast_log_loss(y[~train, 0], np.full(len(p), base))
    assert ll_net <= ll_base + 0.01


def test_onnx_export_matches_torch(tiny) -> None:
    data, cfg = tiny
    y = nnp.labels(data)
    train = data.fold != 0
    fitted = fit_net(data.x[train], y[train], data.actions["match_id"].to_numpy()[train], cfg)
    x = data.x[~train][:300]
    torch_p = predict(fitted, x)
    onnx_p = onnx_probability(to_onnx(fitted), x)
    assert onnx_p.shape == torch_p.shape
    assert np.abs(onnx_p - torch_p).max() < 1e-4


def test_benchmark_uses_the_vaep_folds_and_applies_the_rule(tiny, tmp_path) -> None:
    data, cfg = tiny
    bench = nnp.cross_fit(data, cfg)
    assert len(bench.nets) == cfg["folds"]["k"]
    for t in vaep.TARGETS:
        for m in nnp.MODELS:
            assert (bench.oof[t][m] > 0).all() and (bench.oof[t][m] < 1).all()
    targets = nnp.evaluate_targets(data, bench, cfg)
    decision = nnp.decide(targets)
    assert set(decision["differences"]) == set(vaep.TARGETS)
    assert decision["ship_network"] == all(d["hi"] < 0 for d in decision["differences"].values())
    cost = nnp.cost_summary(bench.cost)
    manifest = write_exports(tmp_path, bench.nets, cfg, decision, {"cost": cost})
    assert manifest["shipped"] == decision["ship_network"]
    assert len(list(tmp_path.glob("fold*.onnx"))) == (cfg["folds"]["k"] if decision["ship_network"] else 0)


def test_the_rule_requires_both_targets_to_win() -> None:
    def block(lo: float, hi: float) -> dict:
        return {
            "paired": [
                {
                    "model": "neural",
                    "baseline": "xgboost",
                    "metric": "log_loss",
                    "estimate": (lo + hi) / 2,
                    "lo": lo,
                    "hi": hi,
                    "excludes_zero": lo > 0 or hi < 0,
                }
            ]
        }

    assert nnp.decide({"scores": block(-0.002, -0.0005), "concedes": block(-0.001, -0.0002)})["ship_network"]
    assert not nnp.decide({"scores": block(-0.002, -0.0005), "concedes": block(-0.001, 0.0001)})["ship_network"]
    worse = nnp.decide({"scores": block(0.0002, 0.001), "concedes": block(-0.001, 0.0004)})
    assert not worse["ship_network"] and "worse" in worse["verdict"]
