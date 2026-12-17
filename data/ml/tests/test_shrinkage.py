"""Shrinkage and the hierarchical finishing model on synthetic data (no StatsBomb data needed)."""
import numpy as np
import pandas as pd

from ml.finishing import model as fin
from ml.shrinkage import core, export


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
