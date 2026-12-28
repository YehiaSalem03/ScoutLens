"""How stable the roles are, and how soft: the checks next to the k-means roles.

Stability: refit the group's k-means on random 80% subsamples, give EVERY player the role of the nearest subsample
centroid, and compare that labelling with the full-data one by the adjusted Rand index (1 = same partition, 0 = no
better than chance). A structureless reference (Gaussian noise with the group's mean and covariance, same pipeline)
shows what an ARI looks like when there are no roles to find. The share of subsamples that pick the same k tells
whether k is stable. Soft membership: a diagonal-covariance Gaussian mixture at the chosen k, its components matched
to the k-means roles; each player gets a share per role.

Only aggregates leave this module: no per-player memberships are returned or written.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from scipy.optimize import linear_sum_assignment
from sklearn.metrics import adjusted_rand_score
from sklearn.mixture import GaussianMixture

from .kmeans import SEED, GroupFit, fit_group


def _assign(z: np.ndarray, centroids: np.ndarray) -> np.ndarray:
    d = ((z[:, None, :] - centroids[None, :, :]) ** 2).sum(axis=2)
    return d.argmin(axis=1)


def _summary(values: list[float]) -> dict[str, float]:
    arr = np.asarray(values, dtype=float)
    return {
        "mean": float(arr.mean()),
        "lo": float(np.percentile(arr, 5)),
        "hi": float(np.percentile(arr, 95)),
        "n": int(len(arr)),
    }


def subsample_stability(z: np.ndarray, fit: GroupFit, n: int, fraction: float, seed: int) -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    size = max(int(round(fraction * len(z))), 3)
    aris, ks = [], []
    for _ in range(n):
        pick = rng.choice(len(z), size=size, replace=False)
        sub = fit_group(z[pick], seed=int(rng.integers(0, 2**31 - 1)))
        if sub is None:
            continue
        ks.append(sub.k)
        # A subsample that picks another k still counts: the partition changed, and the ARI says by how much.
        aris.append(adjusted_rand_score(fit.labels, _assign(z, sub.centroids)))
    k_counts = {str(k): int(sum(1 for x in ks if x == k)) for k in sorted(set(ks))}
    return {
        "ari": _summary(aris),
        "k_same_share": float(np.mean([k == fit.k for k in ks])) if ks else 0.0,
        "k_counts": k_counts,
    }


def null_stability(z: np.ndarray, n: int, fraction: float, seed: int) -> dict[str, Any] | None:
    """The same procedure on Gaussian data with the group's mean and covariance: the ARI of 'roles' that are not there."""
    rng = np.random.default_rng(seed)
    cov = np.cov(z, rowvar=False)
    fake = rng.multivariate_normal(z.mean(axis=0), cov, size=len(z), check_valid="ignore")
    full = fit_group(fake, seed=SEED)
    if full is None:
        return None
    out = subsample_stability(fake, full, n, fraction, seed + 1)
    out["k"] = full.k
    return out


def seed_stability(z: np.ndarray, fit: GroupFit, seeds: list[int]) -> dict[str, float]:
    """ARI between the committed fit and refits of the same data from other random starts."""
    aris = []
    for s in seeds:
        other = fit_group(z, seed=s, pinned_k=fit.k)
        if other is not None:
            aris.append(adjusted_rand_score(fit.labels, other.labels))
    return {"mean": float(np.mean(aris)), "min": float(np.min(aris)), "n": len(aris)}


def soft_membership(z: np.ndarray, fit: GroupFit, cfg: dict[str, Any]) -> dict[str, Any]:
    """Aggregate soft-membership figures of a diagonal Gaussian mixture matched to the k-means roles."""
    gm = GaussianMixture(
        n_components=fit.k,
        covariance_type=cfg["covariance_type"],
        n_init=cfg["n_init"],
        reg_covar=cfg["reg_covar"],
        random_state=cfg["seed"],
    ).fit(z)
    # Component j plays role i when its mean is the closest to that centroid (one-to-one).
    cost = ((fit.centroids[:, None, :] - gm.means_[None, :, :]) ** 2).sum(axis=2)
    rows, cols = linear_sum_assignment(cost)
    order = cols[np.argsort(rows)]
    post = gm.predict_proba(z)[:, order]
    top = post.max(axis=1)
    second = np.sort(post, axis=1)[:, -2]
    hard = post.argmax(axis=1)
    k = fit.k
    overlap = np.vstack(
        [post[fit.labels == r].mean(axis=0) if (fit.labels == r).any() else np.zeros(k) for r in range(k)]
    )
    bic = {}
    for kk in range(2, min(fit.k + 3, 9)):
        bic[str(kk)] = float(
            GaussianMixture(
                n_components=kk,
                covariance_type=cfg["covariance_type"],
                n_init=cfg["n_init"],
                reg_covar=cfg["reg_covar"],
                random_state=cfg["seed"],
            )
            .fit(z)
            .bic(z)
        )
    return {
        "k": k,
        "mean_top_share": float(top.mean()),
        "median_top_share": float(np.median(top)),
        "mixed_share": float((top < cfg["ambiguous_below"]).mean()),
        "secondary_share": float((second >= cfg["secondary_at_least"]).mean()),
        "agreement_with_kmeans": float((hard == fit.labels).mean()),
        "ari_with_kmeans": float(adjusted_rand_score(fit.labels, hard)),
        "mean_membership_by_role": [[float(v) for v in row] for row in overlap],
        "bic_by_k": bic,
        "bic_best_k": int(min(bic, key=lambda x: bic[x])),
    }


def committed_drift(
    z: np.ndarray, fit: GroupFit, dims: list[str] | None, committed_group: dict[str, Any] | None
) -> dict[str, Any] | None:
    """ARI between today's fit and the committed roles applied to today's vectors (how stale the committed centroids are)."""
    if not committed_group or (dims is not None and committed_group.get("dims") != dims):
        return None
    centroids = np.asarray(committed_group["centroids"], dtype=float)
    if centroids.shape[1] != z.shape[1]:
        return None
    return {
        "ari": float(adjusted_rand_score(fit.labels, _assign(z, centroids))),
        "committed_k": int(centroids.shape[0]),
    }


def group_report(
    z: np.ndarray,
    fit: GroupFit,
    cfg: dict[str, Any],
    seed_offset: int,
    committed: dict[str, Any] | None = None,
    group: str | None = None,
    dims: list[str] | None = None,
) -> dict[str, Any]:
    st, gm = cfg["stability"], cfg["gmm"]
    committed_group = ((committed or {}).get("groups") or {}).get(group or "")
    return {
        "drift": committed_drift(z, fit, dims, committed_group),
        "n": int(len(z)),
        "dims": int(z.shape[1]),
        "k": fit.k,
        "silhouette": fit.silhouette,
        "sizes": fit.sizes,
        "subsample": subsample_stability(
            z, fit, st["n_subsamples"], st["subsample_fraction"], st["seed"] + seed_offset
        ),
        "null": null_stability(z, st["n_null"], st["subsample_fraction"], st["seed"] + 1000 + seed_offset),
        "seed": seed_stability(z, fit, [11, 22, 33, 44, 55]),
        "soft": soft_membership(z, fit, gm),
    }
