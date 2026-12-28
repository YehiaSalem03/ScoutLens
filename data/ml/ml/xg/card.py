"""The xG model card, built from reports/xg/metrics.json."""

from __future__ import annotations

from typing import Any

from ml.common.cards import fmt_ci, render_model_card

from .report import METRIC_LABELS, MODEL_ORDER, paired_rows


def build_card(summary: dict[str, Any], manifest: dict[str, Any] | None = None) -> str:
    ctx, h = summary["context"], summary["harness"]
    held, cv, lc = h["held_out"], h["cv"], h["learning_curve"]
    p = {(r["model"], r["baseline"], r["metric"]): r for r in held["paired"]}
    sb_vs = p[("statsbomb_xg", "logistic_regression", "log_loss")]
    tuned_vs = p[("xgboost_tuned", "logistic_regression", "log_loss")]
    full_ll = lc["curves"]["logistic_regression"]
    ref = min(full_ll[:-1] or full_ll, key=lambda r: abs(r["fraction"] - 0.6))
    last, prev = full_ll[-1]["mean"], ref["mean"]
    shipped = manifest["shipped_model_id"] if manifest else "see exports/xg/manifest.json"
    v2v1 = p[("logistic_regression", "logistic_regression_v1", "log_loss")]
    cv_v2v1 = {(r["model"], r["baseline"], r["metric"]): r for r in cv["paired"]}[
        ("logistic_regression", "logistic_regression_v1", "log_loss")
    ]
    card = {
        "title": "xG (expected goals), v2",
        "summary": (
            "Predicts the probability that a non-penalty shot becomes a goal, from shot geometry and context. "
            f"Shipped: **{ctx['winner']}** with the v2 shot flags (one-on-one, follows a dribble, deflected). Against v1 (no flags) the held-out log loss changes by "
            f"{v2v1['estimate']:+.4f} (95% CI [{v2v1['lo']:+.4f}, {v2v1['hi']:+.4f}]) and the cross-validated one by {cv_v2v1['estimate']:+.4f} "
            f"([{cv_v2v1['lo']:+.4f}, {cv_v2v1['hi']:+.4f}]). A tuned XGBoost was added to the comparison and "
            + ("does not beat it" if not tuned_vs["excludes_zero"] or tuned_vs["estimate"] > 0 else "beats it")
            + f" on held-out log loss (difference {tuned_vs['estimate']:+.4f}, 95% CI [{tuned_vs['lo']:+.4f}, {tuned_vs['hi']:+.4f}])."
        ),
        "details": [
            f"Shipped model id: `{shipped}`. Logistic regression on standardised features (coefficients folded back to raw units); an ONNX XGBoost is exported alongside.",
            "Features: distance and angle to goal, defenders in the shot cone, goalkeeper distance and off-line position, a missing-freeze-frame flag, first-time, under-pressure, the v2 flags one-on-one, follows-dribble and deflected, body part, shot type, assist type.",
            "Each shot's explanation is exact: coefficient times the feature's distance from the training mean, in log-odds, summing to the shot's distance from the average shot (coefficients.json `explain`).",
            "Penalties are excluded from fitting and priced at the empirical conversion rate "
            f"({ctx['penalty_rate']:.3f}, {ctx['n_penalties_train']} training penalties).",
            "Trained on the training matches only, with C (and XGBoost early stopping) chosen on separate validation matches. No refit on all data.",
        ],
        "intended_use": [
            "Rank and compare chances and players inside ScoutLens, and drive finishing and shot-quality metrics.",
            "Not a betting model, and not a substitute for StatsBomb's own xG, which uses richer freeze-frame information.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only (scope `{ctx['scope']}`).",
            f"Non-penalty shots: {ctx['n_train']} train, {ctx['n_valid']} validation, {ctx['n_test']} test; "
            f"{ctx['m_train']}, {ctx['m_valid']} and {ctx['m_test']} matches. The split is by match.",
            f"Grouped CV pools {cv['n_shots']} shots from {cv['n_matches']} matches.",
        ],
        "tables": [
            {
                "heading": f"Held-out metrics ({held['n_shots']} shots, {held['n_matches']} matches)",
                "note": f"95% intervals from a match-level cluster bootstrap ({held['n_boot']} resamples).",
                "header": ["Model", *(label for _, label in METRIC_LABELS)],
                "rows": [
                    [n, *(fmt_ci(held["ci"][n][m]) for m, _ in METRIC_LABELS)] for n in MODEL_ORDER if n in held["ci"]
                ],
            },
            {
                "heading": "Paired log-loss differences on the held-out matches",
                "note": "Model minus baseline on the same resampled matches. Negative is better.",
                "header": ["Comparison", "Difference [95% CI]", "Interval excludes zero"],
                "rows": paired_rows(held["paired"], "log_loss"),
            },
            {
                "heading": f"Grouped {cv['folds']}-fold cross-validation",
                "note": "Pooled out-of-fold log loss. The tuned model's CV score is optimistic: its hyperparameters were selected on these folds.",
                "header": ["Model", "Log loss [95% CI]", "Fold mean (SD)"],
                "rows": [
                    [
                        n,
                        fmt_ci(cv["ci"][n]["log_loss"]),
                        f"{cv['fold_log_loss'][n]['mean']:.4f} ({cv['fold_log_loss'][n]['sd']:.4f})",
                    ]
                    for n in MODEL_ORDER
                    if n in cv["ci"]
                ],
            },
            {
                "heading": "Learning curve",
                "note": "Held-out log loss against training matches (5 random subsets per size).",
                "header": ["Matches", "Logistic regression", "XGBoost"],
                "rows": [
                    [a["n_matches"], f"{a['mean']:.4f} ({a['sd']:.4f})", f"{b['mean']:.4f} ({b['sd']:.4f})"]
                    for a, b in zip(lc["curves"]["logistic_regression"], lc["curves"]["xgboost"])
                ],
            },
        ],
        "figures": [
            ("Reliability diagram with 95% Wilson bars", "calibration.png"),
            ("Learning curve", "learning_curve.png"),
        ],
        "limitations": [
            f"The held-out set has about {round(held['n_shots'] * held['point']['logistic_regression']['goal_rate'])} goals, so intervals are wide. "
            f"StatsBomb's xG has the lower log loss by {abs(sb_vs['estimate']):.4f} (paired difference 95% CI [{sb_vs['lo']:+.4f}, {sb_vs['hi']:+.4f}]); "
            + (
                "that gap is distinguishable from noise."
                if sb_vs["excludes_zero"]
                else "that gap is not distinguishable from noise at this sample size."
            ),
            f"One season may not be enough: logistic-regression log loss moves {prev - last:+.4f} between {ref['fraction']:.0%} and 100% of the training matches"
            + (
                ", so the curve has not fully flattened."
                if prev - last > 0.0005
                else ", so the curve is essentially flat."
            ),
            "The goalkeeper and defender features come from freeze frames that exist for most, not all, shots; a flag covers the gap.",
            "The flags are StatsBomb annotations recorded with the shot. Deflected is partly a description of what happened after the strike, so it makes the model slightly less of a pure pre-shot chance model; follows-dribble has only a handful of shots and its effect is not distinguishable from zero.",
            "ECE is biased upwards at a 9% base rate and is compared across models, not read against zero.",
        ],
        "licence": [
            "This card holds aggregate numbers only. No StatsBomb event, shot or player rows are committed (docs/DATA_LICENCES.md).",
            "StatsBomb's xG is a benchmark, never a model input.",
        ],
    }
    return render_model_card(card)
