"""The roles stability report: reports/roles/metrics.json and model_card.md (aggregates only, no players)."""

from __future__ import annotations

from typing import Any

from ml.common.cards import render_model_card


def _ari(entry: dict[str, Any] | None) -> str:
    if not entry:
        return "n/a"
    return f"{entry['mean']:.2f} [{entry['lo']:.2f}, {entry['hi']:.2f}]"


def build_card(summary: dict[str, Any]) -> str:
    groups = summary["groups"]
    stab = [
        [
            g,
            r["n"],
            r["k"],
            f"{r['silhouette']:.2f}",
            _ari(r["subsample"]["ari"]),
            f"{100 * r['subsample']['k_same_share']:.0f}%",
            _ari((r["null"] or {}).get("ari")),
            f"{r['seed']['mean']:.2f}",
        ]
        for g, r in groups.items()
    ]
    soft = [
        [
            g,
            f"{r['soft']['mean_top_share']:.2f}",
            f"{100 * r['soft']['mixed_share']:.0f}%",
            f"{100 * r['soft']['secondary_share']:.0f}%",
            f"{r['soft']['agreement_with_kmeans']:.2f}",
            f"{r['soft']['ari_with_kmeans']:.2f}",
            r["soft"]["bic_best_k"],
        ]
        for g, r in groups.items()
    ]
    drift = [
        [
            g,
            (r.get("drift") or {}).get("committed_k", "n/a"),
            r["k"],
            f"{r['drift']['ari']:.2f}" if r.get("drift") else "n/a",
        ]
        for g, r in groups.items()
    ]
    gm = summary["config"]["gmm"]
    return render_model_card(
        {
            "title": "Player roles (k-means, stability and soft membership)",
            "summary": (
                "Roles are k-means clusters of each position group's per-90 z vectors, labelled by a person from the centroid profiles. "
                "This card measures how much to trust them: whether the same roles come back from a different sample, and how many players sit between two roles."
            ),
            "details": [
                f"Fit: seeded k-means per position group, k chosen by silhouette from 3 to 6 with at least {summary['min_cluster_size']} players per role (roles id of a fit on today's vectors: {summary['roles_id']}; committed: {summary.get('committed_roles_id')}).",
                f"Stability: {summary['config']['stability']['n_subsamples']} refits on random {int(100 * summary['config']['stability']['subsample_fraction'])}% subsamples; every player gets the role of the nearest subsample centroid, compared with the full-data roles by the adjusted Rand index (1 = identical partition, 0 = chance). The interval is the 5th to 95th percentile over refits.",
                f"Reference: the same procedure on {summary['config']['stability']['n_null']} subsamples of Gaussian noise with each group's mean and covariance, so an ARI can be read against what data without roles gives.",
                f"Soft roles: a {gm['covariance_type']}-covariance Gaussian mixture at the chosen k, components matched one-to-one to the k-means roles. Each player gets a share per role; the figures below are group aggregates.",
                "Shipped: the hard roles only (profile header, tables, Similar). The soft shares are not stored or shown.",
            ],
            "intended_use": [
                "Reading a role label as a convenient description of a region of the data, not as a category a player belongs to.",
                "Not for ranking players or for claims about a player's 'true' position.",
            ],
            "data": [
                f"Scope {summary['scope']}: Premier League 2015/16, player-seasons with a published per-90 vector ({summary['n_player_seasons']} in all).",
            ],
            "tables": [
                {
                    "heading": "Stability of the roles",
                    "note": "ARI of subsample refits against the committed roles (mean and 5th to 95th percentile). 'Same k' is the share of subsamples whose silhouette picks the same k. 'Noise ARI' is the same measure on data with no roles. 'Seed ARI' compares other random starts on the full data. Noise data that form one elongated cloud (few or strongly correlated dimensions) still split the same way each time, so read the ARI against the noise column, not against zero.",
                    "header": ["Group", "Players", "k", "Silhouette", "ARI", "Same k", "Noise ARI", "Seed ARI"],
                    "rows": stab,
                },
                {
                    "heading": "Committed roles against a refit on today's vectors",
                    "note": (
                        f"The committed roles ({summary.get('committed_roles_id')}) were fitted on an earlier build's vectors, which have changed since; the pipeline "
                        "applies their centroids to today's vectors. This is the ARI between that assignment and a fresh k-means fit on today's vectors."
                    ),
                    "header": ["Group", "Committed k", "Refit k", "ARI"],
                    "rows": drift,
                },
                {
                    "heading": "Soft membership (Gaussian mixture)",
                    "note": f"'Top share' is the mean membership of a player's best role. 'Mixed' is the share of players whose best role gets under {int(100 * gm['ambiguous_below'])}%; 'secondary' the share with a second role at {int(100 * gm['secondary_at_least'])}% or more. The BIC column is the k the mixture itself prefers.",
                    "header": [
                        "Group",
                        "Top share",
                        "Mixed",
                        "Secondary",
                        "Agrees with k-means",
                        "ARI vs k-means",
                        "BIC k",
                    ],
                    "rows": soft,
                },
            ],
            "limitations": [
                "27 to 80 players per group: a few players moving changes a cluster. Treat a role as stable only where the ARI interval sits clearly above the noise reference.",
                "k-means assumes round clusters; a diagonal mixture assumes uncorrelated dimensions inside a role. Neither is true of football data, and the two methods disagree on the hardest groups, as the agreement column shows.",
                "Labels are human readings of the centroid profiles (docs/roles-validation.md); the stability numbers say nothing about whether a label is the right word.",
                "z-scores are pooled over one league-season, so roles describe players relative to the Premier League 2015/16.",
            ],
            "licence": ["Aggregate numbers only; no player rows, names or memberships are committed in this report."],
        }
    )
