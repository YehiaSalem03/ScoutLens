"""The VAEP evaluation report and model card, built from reports/vaep/metrics.json (aggregates only)."""

from __future__ import annotations

from typing import Any

from ml.common.cards import fmt_ci, md_table, render_model_card

METRICS = [("log_loss", "Log loss"), ("brier", "Brier"), ("ece", "ECE")]
MODEL_LABELS = {"prior": "Base rate", "logistic_regression": "Logistic regression", "xgboost": "XGBoost (shipped)"}
TARGET_LABELS = {"scores": "P(score within the horizon)", "concedes": "P(concede within the horizon)"}


def _ci_rows(block: dict[str, Any]) -> list[list[str]]:
    rows = []
    for model, label in MODEL_LABELS.items():
        point = block["point"][model]
        ci = block["ci"][model]
        rows.append(
            [label, *(fmt_ci(ci[m]) for m, _ in METRICS), f"{point['auc']:.4f}", f"{block['skill'][model]:+.1%}"]
        )
    return rows


def _paired_rows(block: dict[str, Any], metric: str) -> list[list[str]]:
    return [
        [
            f"XGBoost vs {MODEL_LABELS[p['baseline']].lower()}",
            f"{p['estimate']:+.5f} [{p['lo']:+.5f}, {p['hi']:+.5f}]",
            "yes" if p["excludes_zero"] else "no",
        ]
        for p in block["paired"]
        if p["metric"] == metric
    ]


def _reliability_rows(rel: dict[str, Any]) -> list[list[str]]:
    labels = {
        "vaep": "VAEP per 90 (all actions)",
        "vaep_pass_carry": "VAEP per 90 (passes and carries)",
        "xt_added": "xT added per 90 (passes and carries)",
    }
    return [
        [labels[k], f"{v['r_half']:.3f} [{v['lo']:.3f}, {v['hi']:.3f}]", f"{v['r_season']:.3f}"]
        for k, v in rel["metrics"].items()
    ]


def _reliability_paired(rel: dict[str, Any]) -> list[list[str]]:
    return [
        [
            f"{p['model']} minus {p['baseline']}",
            f"{p['estimate']:+.3f} [{p['lo']:+.3f}, {p['hi']:+.3f}]",
            "yes" if p["excludes_zero"] else "no",
        ]
        for p in rel["paired"]
    ]


def _curve_rows(curves: dict[str, Any]) -> list[list[Any]]:
    return [
        [a["n_matches"], f"{a['mean']:.5f} ({a['sd']:.5f})", f"{b['mean']:.5f} ({b['sd']:.5f})"]
        for a, b in zip(curves["scores"], curves["concedes"])
    ]


def _type_rows(types: list[dict[str, Any]]) -> list[list[Any]]:
    return [
        [
            t["type"],
            t["group"],
            t["n"],
            f"{t['success_rate']:.1%}",
            f"{t['mean_vaep'] * 1000:+.2f}",
            f"{t['mean_offensive'] * 1000:+.2f}",
            f"{t['mean_defensive'] * 1000:+.2f}",
        ]
        for t in types
    ]


def render_report(summary: dict[str, Any]) -> str:
    ctx, tg = summary["context"], summary["targets"]
    lines = [
        "# VAEP evaluation",
        "",
        f"Out-of-fold only: every action is rated by models that never saw its match ({ctx['folds']} folds by match). "
        "Aggregates only, no action or player rows. Intervals are 95%, from a match-level cluster bootstrap "
        f"({ctx['n_boot']} resamples of whole matches).",
        "",
        f"- Scope: {ctx['scope']}; {ctx['n_actions']} actions in {ctx['n_matches']} matches; {ctx['n_features']} features from the last three actions.",
        f"- Label horizon: the next {ctx['horizon']} actions of the same period (the action itself counts).",
        f"- Fixed priors for penalties and corners (observed scoring rate in the horizon): penalty {ctx['priors']['penalty']:.3f}, corner {ctx['priors']['corner']:.3f}.",
        "",
    ]
    for t, block in tg.items():
        lines += [
            f"## {TARGET_LABELS[t]}",
            "",
            f"Base rate {block['base_rate']:.4f} over {block['n_actions']} actions. Skill is the log-loss reduction against the base rate.",
            "",
            *md_table(["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"], _ci_rows(block)),
            "",
        ]
        for metric, label in METRICS[:1]:
            lines += [
                f"### Paired {label.lower()} differences",
                "",
                "Negative means XGBoost is better. Same resampled matches for both models.",
                "",
                *md_table(["Comparison", "Difference [95% CI]", "Interval excludes zero"], _paired_rows(block, metric)),
                "",
            ]
        lines += [
            "### Calibration (XGBoost, equal-count bins)",
            "",
            f"![calibration]({t}_calibration.png)",
            "",
            *md_table(
                ["Bin", "n", "Mean predicted", "Observed [95% Wilson]"],
                [
                    [i, r["n"], f"{r['mean_pred']:.5f}", f"{r['observed']:.5f} [{r['lo']:.5f}, {r['hi']:.5f}]"]
                    for i, r in enumerate(block["calibration"]["xgboost"], 1)
                ],
            ),
            "",
            f"Per-fold XGBoost log loss: {', '.join(f'{v:.5f}' for v in block['xgb_log_loss_per_fold'])}.",
            "",
        ]
    lines += [
        "## Learning curve",
        "",
        "Held-out log loss of the boosted model on one fold, against the number of training matches (mean over random subsets, SD in brackets).",
        "",
        "![learning curve](learning_curve.png)",
        "",
        *md_table(["Matches", "Scores", "Concedes"], _curve_rows(summary["learning_curve"])),
        "",
        "## Reliability against xT",
        "",
        f"Split-half reliability across {summary['reliability']['n_players']} outfield players with at least the minutes bar in both halves "
        "(matches numbered by date; odd against even). The season column steps r up with Spearman-Brown.",
        "",
        *md_table(["Metric", "Half-split r [95% CI]", "Season r"], _reliability_rows(summary["reliability"])),
        "",
        "Paired differences in r (players resampled together):",
        "",
        *md_table(
            ["Comparison", "Difference [95% CI]", "Interval excludes zero"], _reliability_paired(summary["reliability"])
        ),
        "",
        "## Does the value track results?",
        "",
        f"Team-match VAEP totals against goal difference over {summary['team_validity']['n_team_matches']} team-matches: "
        f"r = {summary['team_validity']['r_goal_difference']:.3f} [{summary['team_validity']['lo']:.3f}, {summary['team_validity']['hi']:.3f}].",
        "",
        "## Mean value per action type (per 1000 actions)",
        "",
        *md_table(["Type", "Group", "n", "Success", "VAEP", "Offensive", "Defensive"], _type_rows(summary["types"])),
        "",
    ]
    return "\n".join(lines)


def build_card(summary: dict[str, Any], manifest: dict[str, Any] | None = None) -> str:
    ctx, tg, rel = summary["context"], summary["targets"], summary["reliability"]
    s, c = tg["scores"], tg["concedes"]
    vs_lr = {
        t: next(p for p in tg[t]["paired"] if p["baseline"] == "logistic_regression" and p["metric"] == "log_loss")
        for t in tg
    }
    vs_xt = next(p for p in rel["paired"] if p["model"] == "vaep_pass_carry")
    vs_xt_all = next(p for p in rel["paired"] if p["model"] == "vaep")
    lc = summary["learning_curve"]["scores"]
    model_id = manifest["model_id"] if manifest else "see exports/vaep/manifest.json"
    card = {
        "title": "VAEP (possession value, gradient boosted)",
        "summary": (
            "Values every on-the-ball action by how much it changes the chance that its team scores, and the chance that it concedes, within the next "
            f"{ctx['horizon']} actions (Decroos et al., 2019). Two XGBoost classifiers, cross-fitted by match in {ctx['folds']} folds, so no action is valued by a model that saw its match. "
            f"Against the best simpler model (logistic regression) the log-loss difference is {vs_lr['scores']['estimate']:+.5f} [{vs_lr['scores']['lo']:+.5f}, {vs_lr['scores']['hi']:+.5f}] for scoring and "
            f"{vs_lr['concedes']['estimate']:+.5f} [{vs_lr['concedes']['lo']:+.5f}, {vs_lr['concedes']['hi']:+.5f}] for conceding. "
            f"On passes and carries, VAEP per 90 has a half-split reliability of {rel['metrics']['vaep_pass_carry']['r_half']:.2f} against {rel['metrics']['xt_added']['r_half']:.2f} for xT "
            f"(difference {vs_xt['estimate']:+.3f} [{vs_xt['lo']:+.3f}, {vs_xt['hi']:+.3f}])."
        ),
        "details": [
            f"Model id `{model_id}`: ten ONNX gradient-boosted classifiers (P(score) and P(concede), one per fold), scored in the data build with onnxruntime. Each match uses the model of its fold, so the shipped values are out of fold.",
            f"Actions: SPADL-like (passes by restart, carries, take-ons, shots, penalties, tackles, interceptions, clearances, blocks, recoveries, keeper actions, fouls, bad touches, aerial losses); {ctx['n_features']} features from the last three actions in the acting team's frame (type, result, body part, start and end, distance and angle to goal, gaps), the clock and the score.",
            "Value of an action = (P(score) after it minus the same team's P(score) before it) minus (P(concede) after it minus P(concede) before it). Before-values come from the previous action (swapped when possession changed), reset to 0 after a goal, a period change or a gap over 10 seconds; penalties and corners start from their observed scoring rate.",
            f"Hyperparameters are fixed in configs/vaep.yaml (no search on these folds): {ctx['xgb']['n_estimators']} trees, depth {ctx['xgb']['max_depth']}, learning rate {ctx['xgb']['learning_rate']}.",
        ],
        "intended_use": [
            "Rate players on all of their actions, not only shots, and list the actions that moved a match most.",
            "Not a measure of a single action's quality in isolation: it rewards what followed in the next ten actions, so a good pass into a wasted chance is credited less than the same pass into a goal.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only (scope `{ctx['scope']}`): {ctx['n_actions']} actions in {ctx['n_matches']} matches.",
            "Folds are a fixed hash of the match id. Labels and features never cross a match; label windows stop at the end of a period.",
        ],
        "tables": [
            {
                "heading": "Out-of-fold metrics: scoring",
                "note": "95% cluster-bootstrap intervals. Skill: log-loss reduction against the base rate.",
                "header": ["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"],
                "rows": _ci_rows(s),
            },
            {
                "heading": "Out-of-fold metrics: conceding",
                "note": "Same layout.",
                "header": ["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"],
                "rows": _ci_rows(c),
            },
            {
                "heading": "Paired log-loss differences",
                "note": "XGBoost minus baseline on the same resampled matches. Negative is better.",
                "header": ["Comparison", "Difference [95% CI]", "Interval excludes zero"],
                "rows": [
                    [f"{TARGET_LABELS[t]}: " + r[0], r[1], r[2]] for t in tg for r in _paired_rows(tg[t], "log_loss")
                ],
            },
            {
                "heading": "Learning curve (held-out log loss)",
                "note": "One fold held out; the boosted model trained on a share of the other folds' matches.",
                "header": ["Matches", "Scores", "Concedes"],
                "rows": _curve_rows(summary["learning_curve"]),
            },
            {
                "heading": "Reliability against xT",
                "note": f"{rel['n_players']} outfield players. Paired difference VAEP (all actions) minus xT: {vs_xt_all['estimate']:+.3f} [{vs_xt_all['lo']:+.3f}, {vs_xt_all['hi']:+.3f}].",
                "header": ["Metric", "Half-split r [95% CI]", "Season r"],
                "rows": _reliability_rows(rel),
            },
        ],
        "figures": [
            ("Scoring calibration", "scores_calibration.png"),
            ("Conceding calibration", "concedes_calibration.png"),
            ("Learning curve", "learning_curve.png"),
        ],
        "limitations": [
            "A single season. The scoring learning curve moves "
            f"{lc[-2]['mean'] - lc[-1]['mean']:+.5f} between {lc[-2]['n_matches']} and {lc[-1]['n_matches']} training matches, so the curve is "
            + (
                "still falling and more matches would help."
                if lc[-2]["mean"] - lc[-1]["mean"] > 0.0002
                else "essentially flat."
            ),
            "Goals are rare in a ten-action window (about 5%), so log loss gains are small in absolute terms; read the intervals, not only the point values.",
            "Values depend on the actions that follow, so players on teams that finish well look better; that is a property of VAEP, not a fix for it.",
            f"The tracking-free design cannot see off-the-ball work. Team-match VAEP totals correlate {summary['team_validity']['r_goal_difference']:.2f} with goal difference.",
            "Own goals are credited to the team that benefits and charged as a bad touch to the player.",
        ],
        "licence": [
            "This card holds aggregate numbers only. No StatsBomb events, actions or player rows are committed (docs/DATA_LICENCES.md).",
            "Per-action values exist only in the local, uncommitted DuckDB build.",
        ],
    }
    return render_model_card(card)
