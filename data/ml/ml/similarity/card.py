"""The similarity benchmark's model card and figures, from reports/similarity/metrics.json (aggregates only)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ml.common.cards import fmt_ci, render_model_card

LABELS = {
    "weighted_cosine": "Weighted cosine (shipped before)",
    "cosine": "Cosine, no weights",
    "euclidean": "Euclidean distance",
    "cosine_magnitude": "Cosine times length ratio",
    "pca_whitened_cosine": "PCA-whitened cosine",
    "mahalanobis": "Mahalanobis distance",
    "noise_whitened": "Noise-whitened distance",
    "noise_whitened_cosine": "Noise-whitened cosine",
}


def _diff(entry: dict[str, Any] | None) -> str:
    if not entry:
        return "baseline"
    mark = " *" if entry["excludes_zero"] else ""
    return f"{entry['estimate']:+.3f} [{entry['lo']:+.3f}, {entry['hi']:+.3f}]{mark}"


def plot_recall(summary: dict[str, Any], path: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    models = summary["evaluation"]["models"]
    names = list(models)
    fig, ax = plt.subplots(figsize=(7, 0.34 * len(names) + 1.4))
    for i, k in enumerate(("recall@1", "recall@5")):
        est = [models[n]["recall"][k]["estimate"] for n in names]
        err = [
            [e - models[n]["recall"][k]["lo"] for e, n in zip(est, names)],
            [models[n]["recall"][k]["hi"] - e for e, n in zip(est, names)],
        ]
        ys = [j + (i - 0.5) * 0.36 for j in range(len(names))]
        ax.barh(
            ys,
            est,
            height=0.34,
            xerr=err,
            color=["#9aa5b1", "#2f5fd0"][i],
            ecolor="#444",
            error_kw={"lw": 0.8},
            label=k,
        )
        ax.axvline(summary["evaluation"]["chance"][k], color=["#9aa5b1", "#2f5fd0"][i], ls=":", lw=1)
    ax.set_yticks(range(len(names)), [LABELS.get(n, n) for n in names], fontsize=8)
    ax.invert_yaxis()
    ax.set_xlabel("Recall (95% CI over players); dotted lines: chance")
    ax.legend(fontsize=8, loc="lower right")
    fig.tight_layout()
    fig.savefig(path, dpi=130)
    plt.close(fig)


def plot_curve(summary: dict[str, Any], path: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(6.4, 4.2), dpi=130)
    for i, (name, rows) in enumerate(summary["learning_curve"].items()):
        xs = [r["n_players"] for r in rows]
        mean = [r["mean"] for r in rows]
        sd = [r["sd"] for r in rows]
        colour = ["#9aa5b1", "#2f5fd0", "#d95f02", "#2ca02c"][i % 4]
        ax.plot(xs, mean, marker="o", markersize=4, linewidth=1.4, color=colour, label=LABELS.get(name, name))
        ax.fill_between(
            xs, [m - s for m, s in zip(mean, sd)], [m + s for m, s in zip(mean, sd)], color=colour, alpha=0.15
        )
    ax.set_xlabel("Players per group used to fit (average)")
    ax.set_ylabel("Recall@5 (higher is better)")
    ax.set_title("Retrieval against players used to fit")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def build_card(summary: dict[str, Any]) -> str:
    ev = summary["evaluation"]
    models = ev["models"]
    decision = ev["decision"]
    base = summary["decision_rule"]["baseline"]
    rows = [
        [
            LABELS.get(n, n),
            fmt_ci(m["recall"]["recall@1"], 3),
            fmt_ci(m["recall"]["recall@5"], 3),
            _diff(m["paired"].get("recall@1")),
            _diff(m["paired"].get("recall@5")),
            f"{m['mrr']['estimate']:.3f}",
        ]
        for n, m in models.items()
    ]
    groups = list(next(iter(models.values()))["per_group"])
    per_group = [
        [LABELS.get(n, n)]
        + [f"{m['per_group'][g]['recall@1']:.2f} / {m['per_group'][g]['recall@5']:.2f}" for g in groups]
        for n, m in models.items()
    ]
    sens = [
        [
            r["min_half_minutes"],
            r["n_players"],
            f"{r['baseline_recall5']:.3f}",
            f"{r['shipped_recall5']:.3f}",
            _diff(r["paired_recall5"]),
        ]
        for r in summary["sensitivity"]
    ]
    curve_rows = []
    for name, points in summary["learning_curve"].items():
        curve_rows.append([LABELS.get(name, name)] + [f"{p['mean']:.3f} (sd {p['sd']:.3f})" for p in points])
    first = next(iter(summary["learning_curve"].values()))
    tables: list[dict[str, Any]] = [
        {
            "heading": "Retrieval of the same player's other half-season",
            "note": (
                f"{ev['n_queries']} queries from {ev['n_players']} player-seasons with at least {summary['min_half_minutes']:.0f} minutes in each half; chance is "
                f"recall@1 {ev['chance']['recall@1']:.3f} and recall@5 {ev['chance']['recall@5']:.3f}. Intervals resample players ({summary['n_boot']} draws). "
                f"Paired columns are the difference to {LABELS.get(base, base)} on the same resamples; * means the interval excludes zero."
            ),
            "header": ["Candidate", "recall@1", "recall@5", "paired recall@1", "paired recall@5", "MRR"],
            "rows": rows,
        },
        {
            "heading": "Recall by position group (recall@1 / recall@5)",
            "note": "Point estimates only: a group has 27 to 76 players, too few for an interval to say much.",
            "header": ["Candidate"] + groups,
            "rows": per_group,
        },
        {
            "heading": "Learning curve: recall@5 against players used to fit",
            "note": "Learned candidates are fitted on a share of the players outside the query's fold; the baseline has nothing to fit.",
            "header": ["Candidate"] + [f"{p['n_players']:.0f} players" for p in first],
            "rows": curve_rows,
        },
        {
            "heading": "Sensitivity to the minutes bar",
            "header": ["Minutes per half", "Players", "Baseline recall@5", "Shipped recall@5", "Paired difference"],
            "rows": sens,
        },
    ]
    shipped = decision["shipped"]
    reason = decision["reason"]
    for raw, label in LABELS.items():
        reason = reason.replace(f"from {raw} ", f"from {label} ")
    return render_model_card(
        {
            "title": "Similar players (retrieval benchmark)",
            "summary": (
                f"Question: when a season is cut into two halves, does the similarity ranking find the same player's other half among all the players of "
                f"the position group? Verdict: {LABELS.get(shipped, shipped)} ships ({reason})."
            ),
            "details": [
                f"{len(models)} scorers are compared; the learned ones (PCA whitening, Mahalanobis, noise whitening) are fitted on players outside the query's fold only (5 folds).",
                "Noise whitening weights dimensions by how steady they are for the same player: it divides the vector by the square root of the covariance of a player's own half-to-half differences (Ledoit-Wolf shrinkage).",
                f"Decision rule: {summary['decision_rule']['text']}",
                f"Shipped variant id: {summary['similarity_id']}.",
            ],
            "intended_use": [
                "Choosing the ranking behind the Similar page and showing how well it finds a player again.",
                "Not a claim that two different players are alike: retrieving the same player measures consistency, which is necessary for a good ranking, not sufficient.",
            ],
            "data": [
                f"Scope {summary['scope']}: Premier League 2015/16 only. Halves are the odd and even matches of each player's season, by date.",
                "Vectors are the pipeline's per-90 z vectors, recomputed per half (the season vectors are reproduced to 1e-14).",
            ],
            "tables": tables,
            "figures": [("Recall by candidate", "recall.png"), ("Learning curve", "learning_curve.png")],
            "limitations": [
                "The noise-whitened cosine candidate was added after a first run showed the Mahalanobis form of noise whitening winning, because the page's score is a cosine; eight candidates were compared in all, so the paired intervals are not corrected for multiple comparisons.",
                "One league-season: 321 player-seasons across six position groups. Intervals are wide for single groups.",
                "Retrieval of the same player rewards stable, distinctive profiles; it does not check that neighbours are good scouting matches. The usable check of a neighbour is the shared-strengths explanation on the page.",
                "Half-season vectors are noisier than season vectors, so absolute recall understates what the page achieves; the comparison between candidates is the point.",
                "The neural embedding candidate in the plan is not run: with about 60 players per group there is nothing to train on that a covariance estimate does not already capture.",
                "The whitening matrix is fitted on this season's players and applied to the same players; the benchmark's cross-fitting is what supports the claim, not the in-sample ranking.",
            ],
            "licence": ["Aggregate numbers only; no player rows or vectors are committed."],
        }
    )
