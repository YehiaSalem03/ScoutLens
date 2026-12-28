"""Markdown for the xG evaluation report, built from the metrics.json summary (aggregates only)."""

from __future__ import annotations

from typing import Any

from ml.common.cards import fmt_ci, md_table

MODEL_ORDER = ["logistic_regression", "logistic_regression_v1", "xgboost", "xgboost_tuned", "statsbomb_xg"]
METRIC_LABELS = [("log_loss", "Log loss"), ("brier", "Brier"), ("auc", "AUC"), ("ece", "ECE")]


def ci_rows(block: dict[str, Any]) -> list[list[str]]:
    return [
        [name] + [fmt_ci(block["ci"][name][m]) for m, _ in METRIC_LABELS] for name in MODEL_ORDER if name in block["ci"]
    ]


def paired_rows(paired: list[dict[str, Any]], metric: str) -> list[list[str]]:
    rows = []
    for p in paired:
        if p["metric"] != metric:
            continue
        rows.append(
            [
                f"{p['model']} vs {p['baseline']}",
                f"{p['estimate']:+.4f} [{p['lo']:+.4f}, {p['hi']:+.4f}]",
                "yes" if p["excludes_zero"] else "no",
            ]
        )
    return rows


def render_report(summary: dict[str, Any]) -> str:
    ctx, result, h = summary["context"], summary["result"], summary["harness"]
    held, cv, tuning, lc = h["held_out"], h["cv"], h["tuning"], h["learning_curve"]
    lines = [
        "# xG model evaluation",
        "",
        "Held-out matches only (split by match, seeded). Numbers only: no shot rows. Intervals are 95%, from a "
        f"match-level cluster bootstrap ({held['n_boot']} resamples of whole matches).",
        "",
        f"- Scope: {ctx['scope']}",
        f"- Shots (excl. penalties): train {ctx['n_train']}, valid {ctx['n_valid']}, test {ctx['n_test']}",
        f"- Matches: train {ctx['m_train']}, valid {ctx['m_valid']}, test {ctx['m_test']}",
        f"- Penalty constant (empirical conversion, {ctx['n_penalties_train']} training penalties): {ctx['penalty_rate']:.3f}",
        f"- Shipped model (lowest held-out log loss among the v1 models): **{ctx['winner']}**",
        "",
        "## Held-out comparison with intervals",
        "",
        *md_table(["Model", "Log loss", "Brier", "AUC", "ECE"], ci_rows(held)),
        "",
        "ECE is the equal-count 10-bin expected calibration error. With about 9% goals it is biased upwards, so compare it across models rather than against zero.",
        "",
        "## Point metrics (v1 table, unchanged)",
        "",
        *md_table(
            ["Model", "Log loss", "Brier", "AUC", "Mean pred", "Goal rate"],
            [
                [n, *(f"{b['metrics'][k]:.4f}" for k in ("log_loss", "brier", "auc", "mean_pred", "goal_rate"))]
                for n, b in result["models"].items()
            ],
        ),
        "",
        "## Paired differences against logistic regression",
        "",
        'Each row is model minus baseline on the SAME resampled matches, so the interval answers "is B really different from A". '
        "For log loss, Brier and ECE a negative value means the model is better; for AUC a positive one.",
        "",
    ]
    for metric, label in METRIC_LABELS:
        lines += [
            f"### {label}",
            "",
            *md_table(
                ["Comparison", "Difference [95% CI]", "Interval excludes zero"], paired_rows(held["paired"], metric)
            ),
            "",
        ]
    lines += [
        "## Tuned XGBoost",
        "",
        f"Optuna TPE search, {tuning['n_trials']} trials, scored by {tuning['cv_folds']}-fold CV grouped by match on the train+valid matches only. "
        f"Best CV log loss {tuning['best_cv_log_loss']:.4f} (optimistic: it was selected on those folds). "
        "The held-out matches were never used in the search.",
        "",
        *md_table(
            ["Parameter", "Value"],
            [[k, f"{v:.4g}" if isinstance(v, float) else v] for k, v in tuning["params"].items()],
        ),
        "",
        "## Grouped cross-validation",
        "",
        f"{cv['folds']}-fold CV by match over {cv['n_matches']} train+valid matches ({cv['n_shots']} shots). "
        "Pooled out-of-fold predictions, cluster bootstrap intervals. The tuned model's score here is optimistic (see above); the held-out table is the unbiased comparison.",
        "",
        *md_table(
            ["Model", "Log loss", "Brier", "AUC", "ECE", "Fold log loss (mean, SD)"],
            [
                r + [f"{cv['fold_log_loss'][r[0]]['mean']:.4f}, {cv['fold_log_loss'][r[0]]['sd']:.4f}"]
                for r in ci_rows(cv)
            ],
        ),
        "",
        "### Paired log-loss differences (CV)",
        "",
        *md_table(
            ["Comparison", "Difference [95% CI]", "Interval excludes zero"], paired_rows(cv["paired"], "log_loss")
        ),
        "",
        "## Learning curve",
        "",
        "Held-out log loss when training on a fraction of the training matches (5 random subsets each; one standard deviation). "
        "If the curve is still falling at 100%, more matches would help; if it is flat, the features are the limit.",
        "",
        "![learning curve](learning_curve.png)",
        "",
        *md_table(
            ["Matches", "Logistic regression", "XGBoost"],
            [
                [a["n_matches"], f"{a['mean']:.4f} (SD {a['sd']:.4f})", f"{b['mean']:.4f} (SD {b['sd']:.4f})"]
                for a, b in zip(lc["curves"]["logistic_regression"], lc["curves"]["xgboost"])
            ],
        ),
        "",
        f"StatsBomb's own xG on the same held-out matches: {lc['statsbomb_log_loss']:.4f}.",
        "",
        "## Feature effects (logistic regression)",
        "",
        "Log-odds change per one standard deviation of each feature, with 95% match-level bootstrap intervals "
        "(refits on resampled training matches). Positive raises xG.",
        "",
        *md_table(
            ["Feature", "Per-SD effect [95% CI]", "Odds ratio"],
            [
                [f["feature"], f"{f['coef_per_sd']:+.3f} [{f['lo']:+.3f}, {f['hi']:+.3f}]", f"{f['odds_ratio']:.2f}"]
                for f in h["feature_effects"]
            ],
        ),
        "",
        "## Calibration",
        "",
        "![calibration](calibration.png)",
        "",
    ]
    for name in MODEL_ORDER:
        cal = held["calibration"].get(name)
        if cal is None:
            continue
        lines += [
            f"### {name}",
            "",
            *md_table(
                ["Bin", "n", "Mean predicted", "Observed [95% Wilson]"],
                [
                    [i, r["n"], f"{r['mean_pred']:.4f}", f"{r['observed']:.4f} [{r['lo']:.4f}, {r['hi']:.4f}]"]
                    for i, r in enumerate(cal, 1)
                ],
            ),
            "",
        ]
    return "\n".join(lines)
