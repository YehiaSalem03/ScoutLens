"""What picking at random would have scored, worked out exactly.

Design position: drawing n of N eligible players in a group, K of whom turn out to be hits, gives a hypergeometric
number of hits. The groups are drawn independently, so the total is the convolution of their distributions. Nothing is
simulated, so there is no seed and no sampling error.
"""

from __future__ import annotations

from collections.abc import Iterable

import numpy as np
from scipy.stats import hypergeom

# Slack for adding up floating point probabilities.
EPS = 1e-12


def hit_distribution(groups: Iterable[tuple[int, int, int]]) -> np.ndarray:
    """pmf[k] = chance of k hits in total, from (players, hits among them, draws) per group."""
    pmf = np.ones(1)
    for n_players, n_hits, n_draws in groups:
        if n_draws == 0:
            continue
        one = hypergeom(n_players, n_hits, n_draws).pmf(np.arange(n_draws + 1))
        pmf = np.convolve(pmf, one)
    return pmf


def expected_hits(pmf: np.ndarray) -> float:
    return float(np.arange(len(pmf)) @ pmf)


def at_least(pmf: np.ndarray, hits: int) -> float:
    """The chance that random picks score `hits` or more."""
    return float(min(pmf[hits:].sum(), 1.0))


def central_range(pmf: np.ndarray, level: float = 0.95) -> tuple[int, int]:
    """The 2.5% and 97.5% points: the fewest hits whose cumulative chance reaches each."""
    tail = (1 - level) / 2
    cdf = np.cumsum(pmf)
    lo = int(np.searchsorted(cdf, tail - EPS))
    hi = int(np.searchsorted(cdf, 1 - tail - EPS))
    return lo, min(hi, len(pmf) - 1)


def hits_needed(pmf: np.ndarray, alpha: float) -> int:
    """The fewest hits for which random doing as well is under `alpha`. One more than the maximum if none is."""
    for k in range(len(pmf)):
        if at_least(pmf, k) < alpha:
            return k
    return len(pmf)
