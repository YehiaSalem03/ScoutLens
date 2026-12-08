"""Fit and export roles.

    python -m ml.roles.run --parquet ../build/parquet --scope pl1516

Reads player_vectors.parquet and vector_dims.json from the pipeline's Parquet directory and
writes exports/roles/roles.json plus docs/roles-validation.md. Rebuild the pipeline afterwards
so player_season.role_id / role_label are filled from the new centroids.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from .data import group_matrix, load_dims, load_vectors
from .export import build_payload, read_labels, write_roles
from .kmeans import MIN_CLUSTER_SIZE, MIN_GROUP_SIZE, fit_group
from .validation import render_markdown

ML_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = ML_ROOT.parents[1]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", required=True)
    parser.add_argument("--scope", required=True)
    parser.add_argument("--exports", default=str(ML_ROOT / "exports" / "roles"))
    parser.add_argument("--doc", default=str(REPO_ROOT / "docs" / "roles-validation.md"))
    args = parser.parse_args()

    exports = Path(args.exports)
    labels = read_labels(exports / "labels.json")
    dims = load_dims(Path(args.parquet))
    df = load_vectors(Path(args.parquet))

    fits, rows_by_group, z_by_group, skipped = {}, {}, {}, {}
    for group in dims:
        rows, z = group_matrix(df, group, len(dims[group]))
        pinned = (labels.get(group) or {}).get("k")
        fit = fit_group(z, pinned_k=pinned) if len(rows) else None
        if fit is None:
            skipped[group] = (
                f"{len(rows)} player-seasons: fewer than {MIN_GROUP_SIZE}, or no k in 3-6 gives every cluster at least "
                f"{MIN_CLUSTER_SIZE} players"
            )
            continue
        fits[group], rows_by_group[group], z_by_group[group] = fit, rows, z

    payload = build_payload(fits, dims, labels, args.scope, skipped)
    write_roles(exports, payload)
    doc = render_markdown(fits, rows_by_group, z_by_group, dims, labels, payload, skipped)
    Path(args.doc).write_text(doc, encoding="utf-8")
    print(f"{payload['roles_id']}: " + ", ".join(f"{g} k={f.k} sil={f.silhouette:.3f}" for g, f in fits.items()))


if __name__ == "__main__":
    main()
