"""goal ~ Bernoulli(sigmoid(logit(xG) + delta[position] + u[player])), u ~ N(0, tau^2).

This is the model class of Bayes-xG (Scholtes and Karakus, 2024): a logistic regression with xG as the
baseline plus position and player effects. They sample it with MCMC; here it is fitted by empirical Bayes
(delta and tau by maximum marginal likelihood, the player integral done exactly by Gauss-Hermite quadrature),
because PyMC needs a C compiler that this machine does not have and the quadrature is exact in one dimension.
The player posterior is then a closed-form weighted sum over the same nodes, so it has a proper interval.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from scipy import optimize
from scipy.special import expit, logit, logsumexp

N_NODES = 25
_NODES, _W = np.polynomial.hermite_e.hermegauss(N_NODES)
_LOGW = np.log(_W / np.sqrt(2 * np.pi))
EPS = 1e-6


@dataclass(frozen=True)
class Fit:
    groups: list[str]
    delta: np.ndarray
    tau: float
    nll: float


def _prepare(
    shots: pd.DataFrame, groups: list[str]
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    s = shots.sort_values("player_id", kind="stable")
    base = logit(np.clip(s["xg"].to_numpy(dtype=float), EPS, 1 - EPS))
    y = s["is_goal"].to_numpy(dtype=float)
    gi = s["group"].map({g: i for i, g in enumerate(groups)}).to_numpy()
    pid = s["player_id"].to_numpy()
    starts = np.flatnonzero(np.r_[True, pid[1:] != pid[:-1]])
    return base, y, gi, starts, pid[starts]


def _player_loglik(
    base: np.ndarray, y: np.ndarray, gi: np.ndarray, starts: np.ndarray, delta: np.ndarray, tau: float
) -> np.ndarray:
    eta = base[:, None] + delta[gi][:, None] + tau * _NODES[None, :]
    ll = y[:, None] * eta - np.logaddexp(0.0, eta)
    return np.add.reduceat(ll, starts, axis=0)  # (players, nodes)


def fit_model(shots: pd.DataFrame, groups: list[str] | None = None, start: np.ndarray | None = None) -> Fit:
    groups = groups or sorted(shots["group"].unique())
    base, y, gi, starts, _ = _prepare(shots, groups)

    def nll(theta: np.ndarray) -> float:
        delta, tau = theta[:-1], float(np.exp(theta[-1]))
        lp = _player_loglik(base, y, gi, starts, delta, tau)
        return float(-logsumexp(lp + _LOGW[None, :], axis=1).sum())

    start = np.r_[np.zeros(len(groups)), np.log(0.2)] if start is None else start
    res = optimize.minimize(
        nll, start, method="L-BFGS-B", bounds=[(-3, 3)] * len(groups) + [(-6, 1)], options={"ftol": 1e-9}
    )
    return Fit(groups, res.x[:-1], float(np.exp(res.x[-1])), float(res.fun))


def player_posterior(shots: pd.DataFrame, fit: Fit, level: float = 0.8) -> pd.DataFrame:
    """Posterior mean, sd and central interval of every player's log-odds finishing effect u."""
    base, y, gi, starts, ids = _prepare(shots, fit.groups)
    lp = _player_loglik(base, y, gi, starts, fit.delta, fit.tau) + _LOGW[None, :]
    post = np.exp(lp - logsumexp(lp, axis=1, keepdims=True))
    u = fit.tau * _NODES
    mean = post @ u
    sd = np.sqrt(np.maximum(post @ u**2 - mean**2, 0.0))
    cdf = np.cumsum(post, axis=1)
    tail = (1 - level) / 2
    lo = u[np.minimum((cdf < tail).sum(axis=1), N_NODES - 1)]
    hi = u[np.minimum((cdf < 1 - tail).sum(axis=1), N_NODES - 1)]
    n = np.add.reduceat(np.ones(len(y)), starts)
    g = np.add.reduceat(y, starts)
    return pd.DataFrame({"player_id": ids, "mean": mean, "sd": sd, "lo": lo, "hi": hi, "n_shots": n, "goals": g})


def predict(shots: pd.DataFrame, fit: Fit, effects: pd.DataFrame | None) -> np.ndarray:
    """P(goal) with the position offset, and the player effect when one is known (unseen players get 0)."""
    gmap = {g: i for i, g in enumerate(fit.groups)}
    eta = (
        logit(np.clip(shots["xg"].to_numpy(dtype=float), EPS, 1 - EPS)) + fit.delta[shots["group"].map(gmap).to_numpy()]
    )
    if effects is not None:
        eta = eta + shots["player_id"].map(effects.set_index("player_id")["mean"]).fillna(0.0).to_numpy()
    return np.asarray(expit(eta))


def profile_nll(shots: pd.DataFrame, groups: list[str], tau: float) -> float:
    """Negative marginal log-likelihood with tau held fixed and the position offsets re-optimised."""
    base, y, gi, starts, _ = _prepare(shots, groups)

    def nll(delta: np.ndarray) -> float:
        lp = _player_loglik(base, y, gi, starts, delta, tau)
        return float(-logsumexp(lp + _LOGW[None, :], axis=1).sum())

    res = optimize.minimize(nll, np.zeros(len(groups)), method="L-BFGS-B", bounds=[(-3, 3)] * len(groups))
    return float(res.fun)


def tau_upper_limit(shots: pd.DataFrame, fit: Fit, grid: np.ndarray, chi2: float = 2.71) -> float:
    """Largest tau on `grid` the data does not reject at one-sided 95% (a likelihood-ratio test at the tau = 0 boundary)."""
    ok = [float(t) for t in grid if 2 * (profile_nll(shots, fit.groups, float(t)) - fit.nll) <= chi2]
    return max(ok) if ok else float(grid[0])
