"""The xGOT model card, built from reports/xgot/metrics.json."""

from __future__ import annotations

from typing import Any

from ml.common.cards import fmt_ci, render_model_card
from ml.xg.report import METRIC_LABELS, paired_rows

ORDER = ["xgot_lr", "context_only", "statsbomb_recalibrated", "base_rate"]


def build_card(summary: dict[str, Any], manifest: dict[str, Any] | None = None) -> str:
    ctx, h = summary["context"], summary["harness"]
    held, cv, lc = h["held_out"], h["cv"], h["learning_curve"]
    p = {(r["model"], r["baseline"], r["metric"]): r for r in held["paired"]}
    vs_ctx = p[("xgot_lr", "context_only", "log_loss")]
    shipped = manifest["shipped_model_id"] if manifest else "see exports/xgot/manifest.json"
    verdict = (
        "Placement adds information beyond the chance itself"
        if vs_ctx["excludes_zero"] and vs_ctx["estimate"] < 0
        else "Placement does not measurably improve on the chance alone at this sample size"
    )
    card = {
        "title": "xGOT (post-shot expected goals), v1",
        "summary": (
            "Predicts the probability that an on-target, non-penalty shot is a goal, from the shot context and where the ball "
            f"crossed the goal line. {verdict}: held-out log loss difference against the same model without placement "
            f"{vs_ctx['estimate']:+.4f}, 95% CI [{vs_ctx['lo']:+.4f}, {vs_ctx['hi']:+.4f}]."
        ),
        "details": [
            f"Shipped model id: `{shipped}`. Logistic regression (standardised features, folded back to raw units); applied in the pipeline from coefficients.json.",
            "Features: the xG v2 shot features plus placement: distance from the goal's centre across the goal (dy), height (z), and their squares and product.",
            f"On target means outcome in {', '.join(ctx['on_target'])}. Penalties are excluded.",
            f"Units checked against the raw data: the highest goal in the data crosses the line at z = {ctx['end_z_max_goal']:.2f}; the goal is {ctx['goal_height_yards']} yards (8 ft) high, so end_z is in pitch yards.",
            "Used for goalkeeper goals prevented (xGOT faced minus goals conceded) and shot placement (xGOT minus xG on a player's on-target shots).",
        ],
        "intended_use": [
            "Rate shot-stopping and finishing placement inside ScoutLens.",
            "Not a measure of a single shot's quality before it is taken (that is xG), and not a verdict on one goalkeeper from a handful of shots.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only (scope `{ctx['scope']}`). {ctx['n_on_target_total']} of {ctx['n_shots_total']} shots are on target and non-penalty.",
            f"On-target shots: {ctx['n_train']} train, {ctx['n_valid']} validation, {ctx['n_test']} test, in the same matches as the xG split.",
            f"Grouped CV pools {cv['n_shots']} shots from {cv['n_matches']} matches.",
        ],
        "tables": [
            {
                "heading": f"Held-out metrics ({held['n_shots']} shots, {held['n_matches']} matches)",
                "note": f"95% intervals from a match-level cluster bootstrap ({held['n_boot']} resamples).",
                "header": ["Model", *(label for _, label in METRIC_LABELS)],
                "rows": [[n, *(fmt_ci(held["ci"][n][m]) for m, _ in METRIC_LABELS)] for n in ORDER],
            },
            {
                "heading": "Paired log-loss differences (xgot_lr minus the named model)",
                "note": "Negative is better for xgot_lr, on the same resampled matches.",
                "header": ["Comparison", "Difference [95% CI]", "Interval excludes zero"],
                "rows": paired_rows(held["paired"], "log_loss"),
            },
            {
                "heading": f"Grouped {cv['folds']}-fold cross-validation",
                "header": ["Model", *(label for _, label in METRIC_LABELS)],
                "rows": [[n, *(fmt_ci(cv["ci"][n][m]) for m, _ in METRIC_LABELS)] for n in ORDER],
            },
            {
                "heading": "Learning curve",
                "note": "Held-out log loss against training matches (5 random subsets per size).",
                "header": ["Matches", "With placement", "Context only"],
                "rows": [
                    [a["n_matches"], f"{a['mean']:.4f} ({a['sd']:.4f})", f"{b['mean']:.4f} ({b['sd']:.4f})"]
                    for a, b in zip(lc["curves"]["xgot_lr"], lc["curves"]["context_only"])
                ],
            },
        ],
        "figures": [
            ("Reliability diagram with 95% Wilson bars", "calibration.png"),
            ("Learning curve", "learning_curve.png"),
        ],
        "limitations": [
            f"Only about {round(held['n_shots'] * held['point']['xgot_lr']['goal_rate'])} goals in the held-out set: intervals are wide, and a single goalkeeper faces a few dozen on-target shots in a season, so goals prevented is noisy (see the shrinkage work).",
            "Placement is recorded to a tenth of a yard and only for shots that reach the goal frame; blocked and wayward shots have no xGOT.",
            "The model does not see the goalkeeper's starting position relative to the ball's path, only the freeze-frame distance and line, so some of a keeper's skill is credited to xGOT difficulty and some of an easy shot's difficulty to the keeper.",
            "A deflected shot's recorded end point is after the deflection, which the model treats as the intended placement.",
            "One season; the learning curve shows how much more data would help.",
        ],
        "licence": [
            "This card holds aggregate numbers only. No StatsBomb event, shot or player rows are committed (docs/DATA_LICENCES.md).",
            "StatsBomb's xG is a benchmark (recalibrated on the same shots), never a model input.",
        ],
    }
    return render_model_card(card)
