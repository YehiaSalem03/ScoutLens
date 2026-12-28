"""Fit and export roles.

    python -m ml.roles.run --parquet ../build/parquet --scope pl1516

Reads player_vectors.parquet and vector_dims.json from the pipeline's Parquet directory and
writes exports/roles/roles.json plus docs/roles-validation.md and, with the typical players' names, the uncommitted
data/review/roles-typical-players.md (neither text with --no-doc). Rebuild the pipeline afterwards
so player_season.role_id / role_label are filled from the new centroids.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ml.common.config import load_config

from .card import build_card
from .data import group_matrix, load_dims, load_vectors
from .export import build_payload, read_labels, write_roles
from .kmeans import MIN_CLUSTER_SIZE, MIN_GROUP_SIZE, fit_group
from .stability import group_report
from .validation import PLAYERS_FILE, render_markdown, render_typical_players

ML_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = ML_ROOT.parents[1]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", required=True)
    parser.add_argument("--scope", required=True)
    parser.add_argument("--exports", default=str(ML_ROOT / "exports" / "roles"))
    parser.add_argument("--doc", default=str(REPO_ROOT / "docs" / "roles-validation.md"))
    parser.add_argument(
        "--players-doc",
        default=str(REPO_ROOT / PLAYERS_FILE),
        help="review file with player names; keep it uncommitted",
    )
    parser.add_argument("--reports", default=str(ML_ROOT / "reports" / "roles"))
    parser.add_argument("--no-doc", action="store_true", help="write exports and reports but not the validation doc")
    parser.add_argument("--no-stability", action="store_true", help="skip the stability and soft-membership report")
    parser.add_argument(
        "--report-only",
        action="store_true",
        help="write only reports/roles; leave exports/roles/roles.json and docs/roles-validation.md as committed (a refit changes the roles id and needs the labels re-read)",
    )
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
    committed = (
        json.loads((exports / "roles.json").read_text(encoding="utf-8")) if (exports / "roles.json").exists() else None
    )
    if not args.report_only:
        write_roles(exports, payload)
        if not args.no_doc:
            doc = render_markdown(fits, rows_by_group, dims, labels, payload, skipped)
            Path(args.doc).write_text(doc, encoding="utf-8")
            players = Path(args.players_doc)
            players.parent.mkdir(parents=True, exist_ok=True)
            players.write_text(render_typical_players(fits, rows_by_group, z_by_group, payload), encoding="utf-8")
    if not args.no_stability:
        cfg = load_config("roles")
        groups = {g: group_report(z_by_group[g], fits[g], cfg, i, committed, g, dims[g]) for i, g in enumerate(fits)}
        summary = {
            "scope": args.scope,
            "roles_id": payload["roles_id"],
            "committed_roles_id": (committed or {}).get("roles_id"),
            "min_cluster_size": MIN_CLUSTER_SIZE,
            "n_player_seasons": int(sum(len(r) for r in rows_by_group.values())),
            "config": cfg,
            "groups": groups,
        }
        reports = Path(args.reports)
        reports.mkdir(parents=True, exist_ok=True)
        (reports / "metrics.json").write_text(json.dumps(summary, indent=1) + "\n", encoding="utf-8")
        (reports / "model_card.md").write_text(build_card(summary), encoding="utf-8")
    print(f"{payload['roles_id']}: " + ", ".join(f"{g} k={f.k} sil={f.silhouette:.3f}" for g, f in fits.items()))


if __name__ == "__main__":
    main()
