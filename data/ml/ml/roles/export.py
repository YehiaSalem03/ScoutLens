"""Write `roles.json`: centroids and labels the pipeline assigns roles from.

Design position: the file holds numbers and human-written labels only (no player rows), and
`roles_id` is a content hash, so retraining or relabelling changes `meta.roles_id` and with
it `data_version`, which invalidates every cache. `dims` is stored per group because the
pipeline refuses to assign roles against vectors whose dimensions differ (e.g. a build with
no xG model has fewer dimensions than the fit).
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from .kmeans import MIN_CLUSTER_SIZE, SEED, GroupFit


def default_label(group: str, index: int) -> str:
    return f"{group} role {index + 1}"


def read_labels(path: Path) -> dict:
    """labels.json: {group: {"k": int | null, "k_reason": str, "labels": [str, ...]}}; absent = no labels yet."""
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def roles_id(groups: dict) -> str:
    body = json.dumps(groups, sort_keys=True, separators=(",", ":")).encode()
    return f"roles-{hashlib.sha256(body).hexdigest()[:8]}"


def build_payload(
    fits: dict[str, GroupFit],
    dims: dict[str, list[str]],
    labels: dict,
    scope: str,
    skipped: dict[str, str],
) -> dict:
    groups: dict[str, dict] = {}
    for group, fit in fits.items():
        given = (labels.get(group) or {}).get("labels") or []
        names = [given[i] if i < len(given) else default_label(group, i) for i in range(fit.k)]
        groups[group] = {
            "dims": dims[group],
            "k": fit.k,
            "k_pinned": fit.k_pinned,
            "silhouette": round(fit.silhouette, 6),
            "silhouette_by_k": {str(k): round(s, 6) for k, s in sorted(fit.silhouette_by_k.items())},
            "sizes": fit.sizes,
            "labels": names,
            "centroids": [[round(float(v), 6) for v in row] for row in fit.centroids],
        }
    return {
        "roles_id": roles_id(groups),
        "scope": scope,
        "seed": SEED,
        "min_cluster_size": MIN_CLUSTER_SIZE,
        "skipped": skipped,
        "groups": groups,
    }


def write_roles(exports_dir: Path, payload: dict) -> None:
    exports_dir.mkdir(parents=True, exist_ok=True)
    (exports_dir / "roles.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
