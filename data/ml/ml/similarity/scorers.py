"""The candidate similarity scorers of the retrieval benchmark.

A scorer maps a query vector and a gallery of vectors to a similarity (bigger is more alike). Candidates that
learn something from data (a covariance, a whitening) are fitted only on players OUTSIDE the evaluated fold
(`fit`), so a candidate never sees the player it is asked to find.

  weighted_cosine        the shipped Similar page: cosine after key metrics are weighted 1.5x (the baseline)
  cosine                 the same without the key-metric weights
  euclidean              minus the straight-line distance between z vectors (shape and level)
  cosine_magnitude       cosine times the ratio of the two vector lengths: a weak and an elite player with the
                         same shape no longer match (no parameter to tune)
  pca_whitened_cosine    cosine after PCA whitening, keeping the components that explain 90% of the variance
  mahalanobis            minus the Mahalanobis distance under a Ledoit-Wolf covariance of the training vectors
  noise_whitened         minus the Mahalanobis distance under the covariance of a player's own half-to-half
                         differences (Ledoit-Wolf): dimensions that are noisy for the same player count less
  noise_whitened_cosine  the cosine in that noise-whitened space (a score in [-1, 1], like the shipped one)
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from sklearn.covariance import LedoitWolf

KEY_WEIGHT = 1.5  # tunables.similarity.keyMetricWeight
PCA_VARIANCE = 0.90
Scorer = Callable[[np.ndarray, np.ndarray], np.ndarray]


@dataclass(frozen=True)
class Training:
    """What a learned candidate may use: the season vectors and the half-to-half differences of other players."""

    z_full: np.ndarray  # (m, d)
    half_diff: np.ndarray  # (m, d) half 0 minus half 1
    key_mask: np.ndarray  # (d,)


def _unit(x: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(x, axis=1, keepdims=True)
    return np.divide(x, norm, out=np.zeros_like(x), where=norm > 0)


def _cosine(q: np.ndarray, g: np.ndarray) -> np.ndarray:
    return _unit(q) @ _unit(g).T


def _sq_dist(q: np.ndarray, g: np.ndarray) -> np.ndarray:
    return (q**2).sum(1)[:, None] + (g**2).sum(1)[None, :] - 2 * q @ g.T


def weighted_cosine(train: Training) -> Scorer:
    w = np.where(train.key_mask, KEY_WEIGHT, 1.0)
    return lambda q, g: _cosine(q * w, g * w)


def cosine(train: Training) -> Scorer:
    return lambda q, g: _cosine(q, g)


def euclidean(train: Training) -> Scorer:
    return lambda q, g: -np.sqrt(np.maximum(_sq_dist(q, g), 0.0))


def cosine_magnitude(train: Training) -> Scorer:
    def score(q: np.ndarray, g: np.ndarray) -> np.ndarray:
        nq, ng = np.linalg.norm(q, axis=1)[:, None], np.linalg.norm(g, axis=1)[None, :]
        hi = np.maximum(nq, ng)
        ratio = np.divide(np.minimum(nq, ng), hi, out=np.zeros_like(hi), where=hi > 0)
        return _cosine(q, g) * ratio

    return score


def pca_whitened_cosine(train: Training) -> Scorer:
    mean = train.z_full.mean(axis=0)
    centred = train.z_full - mean
    u, s, vt = np.linalg.svd(centred, full_matrices=False)
    var = s**2
    keep = int(np.searchsorted(np.cumsum(var) / var.sum(), PCA_VARIANCE) + 1)
    comps = vt[:keep]
    scale = s[:keep] / np.sqrt(max(len(centred) - 1, 1))
    project = lambda x: ((x - mean) @ comps.T) / scale  # noqa: E731
    return lambda q, g: _cosine(project(q), project(g))


def _mahalanobis_from(cov: np.ndarray) -> Scorer:
    vals, vecs = np.linalg.eigh(cov)
    inv_sqrt = vecs @ np.diag(1.0 / np.sqrt(np.maximum(vals, 1e-9))) @ vecs.T
    return lambda q, g: -np.sqrt(np.maximum(_sq_dist(q @ inv_sqrt, g @ inv_sqrt), 0.0))


def noise_root(train: Training) -> np.ndarray:
    """Inverse square root of the noise covariance (a player's own half-to-half differences, halved)."""
    cov = LedoitWolf(assume_centered=True).fit(train.half_diff).covariance_ / 2.0
    vals, vecs = np.linalg.eigh(cov)
    return vecs @ np.diag(1.0 / np.sqrt(np.maximum(vals, 1e-9))) @ vecs.T


def mahalanobis(train: Training) -> Scorer:
    return _mahalanobis_from(LedoitWolf().fit(train.z_full).covariance_)


def noise_whitened_cosine(train: Training) -> Scorer:
    root = noise_root(train)
    return lambda q, g: _cosine(q @ root, g @ root)


def noise_whitened(train: Training) -> Scorer:
    # A player's two halves differ by noise only, so the covariance of the differences (halved) is the noise covariance.
    return _mahalanobis_from(LedoitWolf(assume_centered=True).fit(train.half_diff).covariance_ / 2.0)


CANDIDATES: dict[str, Callable[[Training], Scorer]] = {
    "weighted_cosine": weighted_cosine,
    "cosine": cosine,
    "euclidean": euclidean,
    "cosine_magnitude": cosine_magnitude,
    "pca_whitened_cosine": pca_whitened_cosine,
    "mahalanobis": mahalanobis,
    "noise_whitened": noise_whitened,
    "noise_whitened_cosine": noise_whitened_cosine,
}
BASELINE = "weighted_cosine"
