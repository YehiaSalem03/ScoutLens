"""The app's similarity, applied to the frozen vectors.

Design position: a copy of apps/api/src/similarity (similarity.math.ts and the ordering in similarity.service.ts) for
one competition-season and no filters, tested against the same hand-worked cases. The cosine is taken over the
noise-whitened vector when the group has one, else over the z vector with the key metrics weighted up. The explanation
always uses the unweighted z.
"""

from __future__ import annotations

import math
import unicodedata
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

# packages/shared/src/tunables.ts, similarity.*
KEY_METRIC_WEIGHT = 1.5
SHARED_MIN_Z = 0.5
SHARED_COUNT = 3
SCORE_PLACES = 3
LIMIT = 5

WHITENED = "noise_whitened_cosine"
WEIGHTED = "weighted_cosine"


def cosine(a: Sequence[float], b: Sequence[float], weights: Sequence[float]) -> float:
    """Cosine of the weighted vectors. A vector of all zeros has no direction and scores 0."""
    if not len(a) == len(b) == len(weights):
        raise ValueError(f"vector widths differ: {len(a)}, {len(b)}, {len(weights)}")
    w = np.asarray(weights, dtype=float)
    x = np.asarray(a, dtype=float) * w
    y = np.asarray(b, dtype=float) * w
    na, nb = float(x @ x), float(y @ y)
    if na == 0 or nb == 0:
        return 0.0
    return max(-1.0, min(1.0, float(x @ y) / math.sqrt(na * nb)))


def round_score(score: float) -> float:
    """JavaScript's Math.round: halves go up."""
    f = 10**SCORE_PLACES
    return math.floor(score * f + 0.5) / f


def explain(dims: Sequence[str], a: Sequence[float], b: Sequence[float]) -> dict[str, Any]:
    """Where both are well above the group, strongest first, and the metric they differ most on."""

    def figure(i: int) -> dict[str, Any]:
        return {"metric_id": dims[i], "z_target": float(a[i]), "z_other": float(b[i])}

    both = [i for i in range(len(dims)) if min(a[i], b[i]) > SHARED_MIN_Z]
    shared = sorted(both, key=lambda i: -min(a[i], b[i]))[:SHARED_COUNT]
    best, best_gap = -1, 0.0
    for i in range(len(dims)):
        gap = abs(a[i] - b[i])
        if gap > best_gap:
            best, best_gap = i, gap
    difference = None
    if best >= 0:
        difference = {**figure(best), "higher": "target" if a[best] > b[best] else "other"}
    return {"shared_strengths": [figure(i) for i in shared], "biggest_difference": difference}


def _sort_name(name: str) -> tuple[str, str]:
    plain = "".join(c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c))
    return plain.casefold(), name


def neighbours(
    target: Mapping[str, Any],
    others: Sequence[Mapping[str, Any]],
    dims: Sequence[str],
    key_dims: Sequence[str],
    limit: int = LIMIT,
) -> tuple[str, list[dict[str, Any]]]:
    """(method, the nearest players). Each row has player_id, name, z and zw; `others` is one position group."""
    width = len(dims)
    whitened = target["zw"] is not None and len(target["zw"]) == width
    field = "zw" if whitened else "z"
    key = set(key_dims)
    weights = [1.0 if whitened or d not in key else KEY_METRIC_WEIGHT for d in dims]
    scored = [
        (cosine(target[field], c[field], weights), c)
        for c in others
        if c["player_id"] != target["player_id"]
        and len(c["z"]) == width
        and c[field] is not None
        and len(c[field]) == width
    ]
    scored.sort(key=lambda s: (-s[0], _sort_name(s[1]["name"]), s[1]["player_id"]))
    found = [
        {"player_id": c["player_id"], "score": round_score(score), **explain(dims, target["z"], c["z"])}
        for score, c in scored[:limit]
    ]
    return (WHITENED if whitened else WEIGHTED), found
