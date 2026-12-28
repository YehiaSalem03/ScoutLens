"""Seeded k-means per position group, with k scored by silhouette.

Design position: k is a proposal, not a verdict. The silhouette of every candidate k is
reported so a human can pick the k whose clusters read as football roles (PLAN s9: "k chosen
by silhouette and interpretability"); `labels.json` may pin a k with a stated reason, and
that choice is recorded next to the score it overrode. Everything that could make two runs
differ is fixed: row order (sorted by key), the seed, and cluster numbering (largest cluster
first), so the same inputs always produce the same roles and the same `roles_id`.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

# Fixed so a rerun reproduces the committed roles; changing it is a deliberate retrain.
SEED = 20151601
# Restarts per fit: 10 is sklearn's historical default and is enough for 6-12 dimensions.
N_INIT = 10
K_MIN = 3
K_MAX = 6
# A "role" with fewer players than this is a handful of outliers, not a role: such a k is not
# eligible. 6 is about a third of a 20-team league's regulars at one position (design choice;
# revisit when the scope grows and pools get deeper).
MIN_CLUSTER_SIZE = 6
# Below this many vectors a group gets no roles: with 20 players and 3 clusters the silhouette is noise.
MIN_GROUP_SIZE = 3 * MIN_CLUSTER_SIZE


@dataclass(frozen=True)
class GroupFit:
    k: int
    labels: np.ndarray  # cluster index per input row, canonical numbering
    centroids: np.ndarray  # (k, dims), canonical numbering
    sizes: list[int]
    silhouette: float  # of the chosen k
    silhouette_by_k: dict[int, float]
    k_pinned: bool


def k_candidates(n: int) -> list[int]:
    top = min(K_MAX, n // MIN_CLUSTER_SIZE)
    return list(range(K_MIN, top + 1))


def _fit_k(z: np.ndarray, k: int, seed: int) -> KMeans:
    return KMeans(n_clusters=k, n_init=N_INIT, random_state=seed).fit(z)


def _canonical(labels: np.ndarray, centroids: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Renumber clusters by size (largest first), ties by centroid, so numbering is stable."""
    k = centroids.shape[0]
    sizes = np.bincount(labels, minlength=k)
    order = sorted(range(k), key=lambda c: (-int(sizes[c]), tuple(np.round(centroids[c], 9))))
    remap = np.empty(k, dtype=int)
    for new, old in enumerate(order):
        remap[old] = new
    return remap[labels], centroids[order]


def fit_group(z: np.ndarray, seed: int = SEED, pinned_k: int | None = None) -> GroupFit | None:
    """Fit one position group. Returns None when it is too small or no k gives clusters of >= MIN_CLUSTER_SIZE."""
    n = z.shape[0]
    if n < MIN_GROUP_SIZE:
        return None
    scores: dict[int, float] = {}
    fits: dict[int, KMeans] = {}
    eligible: list[int] = []
    for k in k_candidates(n):
        fit = _fit_k(z, k, seed)
        fits[k] = fit
        scores[k] = float(silhouette_score(z, fit.labels_))
        if int(np.bincount(fit.labels_, minlength=k).min()) >= MIN_CLUSTER_SIZE:
            eligible.append(k)
    if pinned_k is not None:
        if pinned_k not in eligible:
            raise ValueError(
                f"pinned k={pinned_k} is not eligible (needs >= {MIN_CLUSTER_SIZE} players per cluster); eligible: {eligible}"
            )
        chosen = pinned_k
    elif eligible:
        # max() keeps the first (smallest) k on an exact tie: fewer roles are easier to defend.
        chosen = max(eligible, key=lambda k: scores[k])
    else:
        return None
    fit = fits[chosen]
    labels, centroids = _canonical(fit.labels_, fit.cluster_centers_)
    return GroupFit(
        k=chosen,
        labels=labels,
        centroids=centroids,
        sizes=[int(s) for s in np.bincount(labels, minlength=chosen)],
        silhouette=scores[chosen],
        silhouette_by_k=scores,
        k_pinned=pinned_k is not None,
    )
