"""Empirical-Bayes shrinkage: three conjugate families, fitted by marginal likelihood.

Why three families. A per-90 count of a rare action (goals) is a Gamma-Poisson problem, a rate
metric (pass completion) is beta-binomial, and the few signed metrics (xT added, goals prevented)
are Normal-Normal. In each, a prior is fitted across the players of one position group, then every
player's own total pulls their estimate towards that prior in proportion to how little they have
played. The posterior is closed form, so it has an exact mean, sd and quantiles and needs no
sampler (which also keeps `data:build` free of Python).

Over-dispersion. Match-to-match counts vary more than a Poisson says (a player's chance counts
cluster by match and by opponent). A Pearson dispersion `phi` is estimated from the match-level
data, and the totals are divided by it (an effective-sample-size correction), so the interval is
not over-confident. This is the standard quasi-likelihood fix; it is not a full hierarchical model.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import optimize, special, stats

LOG_BOUNDS = (-7.0, 9.0)
LEVEL = 0.8
FAMILIES = ("gamma", "beta", "normal")


@dataclass(frozen=True)
class Posterior:
    """Per-player posterior summaries, in the metric's own units (per 90, or percent for a rate)."""

    mean: np.ndarray
    lo: np.ndarray
    hi: np.ndarray
    sd: np.ndarray


def _clip_log(theta: np.ndarray) -> np.ndarray:
    return np.clip(theta, *LOG_BOUNDS)


def fit_gamma_poisson(y: np.ndarray, e: np.ndarray) -> tuple[float, float]:
    """Gamma(alpha, rate beta) prior on a per-exposure rate; y counts over exposure e (in 90s).

    Maximises the negative-binomial marginal likelihood. `y` may be fractional (a sum of xG): the
    gamma function does not care, which makes this a quasi-likelihood for non-integer totals.
    """
    y, e = np.asarray(y, dtype=float), np.asarray(e, dtype=float)
    mean = max(y.sum() / e.sum(), 1e-6)

    def nll(theta: np.ndarray) -> float:
        a, b = np.exp(_clip_log(theta))
        ll = (
            special.gammaln(a + y)
            - special.gammaln(a)
            - special.gammaln(y + 1.0)
            + a * np.log(b / (b + e))
            + y * np.log(e / (b + e))
        )
        return float(-ll.sum())

    start = np.log([2.0, 2.0 / mean])
    res = optimize.minimize(nll, start, method="L-BFGS-B", bounds=[LOG_BOUNDS, LOG_BOUNDS])
    a, b = np.exp(res.x)
    return float(a), float(b)


def fit_beta_binomial(k: np.ndarray, n: np.ndarray) -> tuple[float, float]:
    """Beta(a, b) prior on a success probability; k successes in n attempts per player."""
    k, n = np.asarray(k, dtype=float), np.asarray(n, dtype=float)
    p = min(max(k.sum() / n.sum(), 1e-4), 1 - 1e-4)

    def nll(theta: np.ndarray) -> float:
        a, b = np.exp(_clip_log(theta))
        ll = (
            special.betaln(k + a, n - k + b)
            - special.betaln(a, b)
            + special.gammaln(n + 1.0)
            - special.gammaln(k + 1.0)
            - special.gammaln(n - k + 1.0)
        )
        return float(-ll.sum())

    start = np.log([2.0 * p * 10, 2.0 * (1 - p) * 10])
    res = optimize.minimize(nll, start, method="L-BFGS-B", bounds=[LOG_BOUNDS, LOG_BOUNDS])
    a, b = np.exp(res.x)
    return float(a), float(b)


def fit_normal(r: np.ndarray, s2: np.ndarray) -> tuple[float, float]:
    """N(mu, tau2) prior on a signed rate; r_p ~ N(mu, tau2 + s2_p) with s2_p the sampling variance."""
    r, s2 = np.asarray(r, dtype=float), np.maximum(np.asarray(s2, dtype=float), 1e-9)

    def nll(theta: np.ndarray) -> float:
        mu, log_tau2 = theta
        v = np.exp(log_tau2) + s2
        return float(0.5 * np.sum(np.log(v) + (r - mu) ** 2 / v))

    start = np.array([float(np.average(r, weights=1 / s2)), np.log(max(float(np.var(r)), 1e-6))])
    res = optimize.minimize(nll, start, method="L-BFGS-B", bounds=[(None, None), (-14.0, 9.0)])
    return float(res.x[0]), float(np.exp(res.x[1]))


def gamma_posterior(
    alpha: float, beta: float, phi: float, y: np.ndarray, e: np.ndarray, level: float = LEVEL
) -> Posterior:
    """Posterior of the per-90 rate; totals are divided by phi, the rate is multiplied back."""
    a = alpha + np.asarray(y, dtype=float) / phi
    b = beta + np.asarray(e, dtype=float)
    tail = (1 - level) / 2
    lo = stats.gamma.ppf(tail, a, scale=1.0 / b) * phi
    hi = stats.gamma.ppf(1 - tail, a, scale=1.0 / b) * phi
    return Posterior(mean=a / b * phi, lo=lo, hi=hi, sd=np.sqrt(a) / b * phi)


def beta_posterior(
    a0: float, b0: float, deff: float, k: np.ndarray, n: np.ndarray, level: float = LEVEL
) -> Posterior:
    """Posterior of a percentage; k and n are divided by the design effect first."""
    k, n = np.asarray(k, dtype=float) / deff, np.asarray(n, dtype=float) / deff
    a, b = a0 + k, b0 + n - k
    tail = (1 - level) / 2
    var = a * b / ((a + b) ** 2 * (a + b + 1.0))
    return Posterior(
        mean=100.0 * a / (a + b),
        lo=100.0 * stats.beta.ppf(tail, a, b),
        hi=100.0 * stats.beta.ppf(1 - tail, a, b),
        sd=100.0 * np.sqrt(var),
    )


def normal_posterior(
    mu: float, tau2: float, r: np.ndarray, s2: np.ndarray, level: float = LEVEL
) -> Posterior:
    s2 = np.maximum(np.asarray(s2, dtype=float), 1e-9)
    w = tau2 / (tau2 + s2)
    mean = mu + w * (np.asarray(r, dtype=float) - mu)
    sd = np.sqrt(w * s2)
    z = stats.norm.ppf(1 - (1 - level) / 2)
    return Posterior(mean=mean, lo=mean - z * sd, hi=mean + z * sd, sd=sd)


def gamma_predictive_interval(
    alpha: float, beta: float, phi: float, y: np.ndarray, e: np.ndarray, e_new: np.ndarray, level: float = LEVEL
) -> tuple[np.ndarray, np.ndarray]:
    """Interval for a new total over exposure e_new (negative binomial), in the metric's own count units."""
    a = alpha + np.asarray(y, dtype=float) / phi
    b = beta + np.asarray(e, dtype=float)
    p = b / (b + np.asarray(e_new, dtype=float))
    tail = (1 - level) / 2
    return stats.nbinom.ppf(tail, a, p) * phi, stats.nbinom.ppf(1 - tail, a, p) * phi


def beta_predictive_interval(
    a0: float, b0: float, deff: float, k: np.ndarray, n: np.ndarray, n_new: np.ndarray, level: float = LEVEL
) -> tuple[np.ndarray, np.ndarray]:
    """Interval for a new success count out of n_new attempts (beta-binomial), in attempts."""
    k, n = np.asarray(k, dtype=float) / deff, np.asarray(n, dtype=float) / deff
    a, b = a0 + k, b0 + n - k
    m = np.maximum(np.rint(np.asarray(n_new, dtype=float) / deff), 1.0)
    tail = (1 - level) / 2
    return stats.betabinom.ppf(tail, m, a, b) * deff, stats.betabinom.ppf(1 - tail, m, a, b) * deff
