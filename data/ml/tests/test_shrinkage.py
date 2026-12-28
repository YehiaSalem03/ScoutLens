"""Shrinkage and the hierarchical finishing model on synthetic data (no StatsBomb data needed)."""

import duckdb
import numpy as np
import pandas as pd

from ml.common.config import load_config
from ml.finishing import model as fin
from ml.gate import report_id_problems
from ml.shrinkage import core, export, pipeline
from ml.shrinkage import data as sdata


def test_gamma_prior_is_recovered_and_shrinks_thin_samples():
    rng = np.random.default_rng(3)
    n = 600
    rate = rng.gamma(shape=4.0, scale=1 / 8.0, size=n)  # prior mean 0.5 per 90
    e = rng.uniform(0.5, 30.0, size=n)
    y = rng.poisson(rate * e).astype(float)
    alpha, beta = core.fit_gamma_poisson(y, e)
    assert 2.5 < alpha < 6.5
    assert 0.4 < alpha / beta < 0.6
    post = core.gamma_posterior(alpha, beta, 1.0, y, e)
    raw = y / e
    assert np.all(post.lo < post.mean) and np.all(post.mean < post.hi)
    # Shrinking is more extreme for thin samples than for long ones, and lowers squared error.
    assert np.mean((post.mean - rate) ** 2) < np.mean((raw - rate) ** 2)
    assert np.mean(post.hi - post.lo) > 0


def test_posterior_interval_covers_at_about_its_level():
    rng = np.random.default_rng(11)
    n = 4000
    a, b = 3.0, 6.0
    rate = rng.gamma(a, 1 / b, size=n)
    e = rng.uniform(1.0, 20.0, size=n)
    y = rng.poisson(rate * e).astype(float)
    post = core.gamma_posterior(a, b, 1.0, y, e, level=0.8)
    cover = float(np.mean((rate >= post.lo) & (rate <= post.hi)))
    assert abs(cover - 0.8) < 0.03


def test_beta_and_normal_posteriors_are_ordered_and_pulled_to_the_prior():
    k, n = np.array([6.0, 60.0]), np.array([10.0, 100.0])
    bp = core.beta_posterior(40.0, 12.0, 1.0, k, n)
    assert np.all(bp.lo < bp.mean) and np.all(bp.mean < bp.hi)
    assert bp.hi[0] - bp.lo[0] > bp.hi[1] - bp.lo[1]
    np_ = core.normal_posterior(0.0, 0.04, np.array([0.6, 0.6]), np.array([0.5, 0.01]))
    assert 0 < np_.mean[0] < np_.mean[1] < 0.6


def test_parity_cases_are_deterministic():
    assert export.parity_cases() == export.parity_cases()


def test_finishing_model_finds_no_player_effect_when_there_is_none():
    rng = np.random.default_rng(5)
    n_players, per = 120, 40
    pid = np.repeat(np.arange(n_players), per)
    xg = np.clip(rng.beta(1.2, 9.0, size=pid.size), 0.01, 0.9)
    shots = pd.DataFrame(
        {
            "player_id": pid,
            "group": np.where(pid % 2 == 0, "ST", "CB"),
            "xg": xg,
            "is_goal": rng.binomial(1, xg),
        }
    )
    fit = fin.fit_model(shots)
    assert fit.tau < 0.15
    eff = fin.player_posterior(shots, fit)
    assert (eff["lo"] <= eff["mean"]).all() and (eff["mean"] <= eff["hi"]).all()
    p = fin.predict(shots, fit, eff)
    assert p.shape == (len(shots),) and ((p > 0) & (p < 1)).all()


def test_finishing_model_detects_a_real_player_effect():
    rng = np.random.default_rng(8)
    n_players, per = 150, 60
    pid = np.repeat(np.arange(n_players), per)
    skill = rng.normal(0, 0.4, size=n_players)
    xg = np.clip(rng.beta(1.5, 8.0, size=pid.size), 0.01, 0.9)
    eta = np.log(xg / (1 - xg)) + skill[pid]
    shots = pd.DataFrame(
        {"player_id": pid, "group": "ST", "xg": xg, "is_goal": rng.binomial(1, 1 / (1 + np.exp(-eta)))}
    )
    fit = fin.fit_model(shots)
    assert 0.2 < fit.tau < 0.6


def test_unshrunk_leaves_out_rates_as_well_as_per90_metrics():
    counts = pd.DataFrame({"metric_id": ["shots", "vaep", "won", "tried"], "total": [1.0, -0.1, 1.0, 2.0]})
    cfg = {
        "support": ["tried"],
        "rates": {"won_pct": ["won", "tried"], "share": ["won", "tried"]},
        "unshrunk": ["vaep", "share"],
    }
    assert [s.metric_id for s in pipeline.build_specs(counts, cfg)] == ["shots", "won", "won_pct"]


def test_unshrunk_groups_get_no_prior_and_leave_the_other_groups_alone():
    rng = np.random.default_rng(4)
    players, games = range(1, 61), range(1, 9)
    matches = pd.DataFrame(
        [(p, m, f"2015-09-{m:02d}", 90.0, "ST" if p <= 30 else "CB") for p in players for m in games],
        columns=sdata.MATCH_COLS,
    )
    rate = {p: rng.gamma(4.0, 0.5) for p in players}
    counts = pd.DataFrame(
        [(p, m, "shots", float(rng.poisson(rate[p]))) for p in players for m in games],
        columns=["player_id", "match_id", "metric_id", "total"],
    )
    cfg = {
        "level": 0.8,
        "fit": {"min_minutes": 300, "min_players": 20},
        "evaluate": {"min_half_minutes": 150, "long_minutes": 900, "n_boot": 50, "seed": 1, "squad_lab": ["x"]},
    }
    specs = [pipeline.Spec("shots", "gamma")]
    every = pipeline.fit_priors(matches, counts, specs, cfg)["shots"]["groups"]
    without = {**cfg, "unshrunk_groups": {"shots": ["ST"], "other": ["CB"]}}
    assert set(every) == {"ST", "CB"}
    assert pipeline.fit_priors(matches, counts, specs, without)["shots"]["groups"] == {"CB": every["CB"]}
    row = pipeline.evaluate_halves(matches, counts, specs, without, {"shots": {"ST", "CB"}})["rows"][0]
    assert row["n_players"] == row["ranked_n_players"] == 30


def test_config_names_real_position_groups_without_a_prior():
    cfg = load_config("shrinkage")
    left_out = cfg["unshrunk_groups"]
    assert {g for groups in left_out.values() for g in groups} <= {"GK", "CB", "FB", "DM_CM", "AM_W", "ST"}
    assert not set(left_out) & set(cfg["unshrunk"])


def test_ranked_score_covers_only_the_ranked_groups_and_changes_nothing_else():
    rng = np.random.default_rng(2)
    players, games = range(1, 61), range(1, 9)
    matches = pd.DataFrame(
        [(p, m, f"2015-09-{m:02d}", 90.0, "ST" if p <= 30 else "CB") for p in players for m in games],
        columns=sdata.MATCH_COLS,
    )
    rate = {p: rng.gamma(4.0, 0.5) for p in players}
    counts = pd.DataFrame(
        [(p, m, "shots", float(rng.poisson(rate[p]))) for p in players for m in games],
        columns=["player_id", "match_id", "metric_id", "total"],
    )
    cfg = {
        "level": 0.8,
        "fit": {"min_minutes": 300, "min_players": 20},
        "evaluate": {"min_half_minutes": 150, "long_minutes": 900, "n_boot": 50, "seed": 1, "squad_lab": ["x"]},
    }
    specs = [pipeline.Spec("shots", "gamma")]
    plain = pipeline.evaluate_halves(matches, counts, specs, cfg)["rows"][0]
    both = pipeline.evaluate_halves(matches, counts, specs, cfg, {"shots": {"ST"}})["rows"][0]
    strikers = pipeline.evaluate_halves(matches[matches["position_group"] == "ST"], counts, specs, cfg)["rows"][0]
    assert all(plain[f] is None for f in pipeline.RANKED_FIELDS)
    assert {k: v for k, v in both.items() if k not in pipeline.RANKED_FIELDS} == {
        k: v for k, v in plain.items() if k not in pipeline.RANKED_FIELDS
    }
    assert both["ranked_n_players"] == 30 and both["n_players"] == 60
    for field in ("gain", "gain_lo", "gain_hi", "coverage"):
        assert both[f"ranked_{field}"] == strikers[field]


def test_ranked_groups_are_those_with_a_percentile(tmp_path):
    path = tmp_path / "x.duckdb"
    con = duckdb.connect(str(path))
    con.execute("CREATE TABLE player_season (comp_season TEXT, player_id INT, position_group TEXT)")
    con.close()
    assert sdata.load_ranked_groups(path, "c") == {}
    con = duckdb.connect(str(path))
    con.execute(
        "CREATE TABLE player_season_metric (comp_season TEXT, player_id INT, metric_id TEXT, percentile DOUBLE)"
    )
    con.execute("INSERT INTO player_season VALUES ('c', 1, 'ST'), ('c', 2, 'CB')")
    con.execute(
        "INSERT INTO player_season_metric VALUES ('c', 1, 'shots', 50), ('c', 2, 'shots', NULL), ('c', 2, 'blocks', 10)"
    )
    con.close()
    assert sdata.load_ranked_groups(path, "c") == {"shots": {"ST"}, "blocks": {"CB"}}


def test_gate_flags_a_report_that_names_another_model():
    assert report_id_problems({"model_id": "a"}, {"model_id": "a"}) == []
    (problem,) = report_id_problems({"model_id": "a"}, {"model_id": "b"})
    assert "for a" in problem and "is b" in problem
