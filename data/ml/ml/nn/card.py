"""The neural benchmark report and model card, built from reports/nn/metrics.json (aggregates only)."""

from __future__ import annotations

from typing import Any

from ml.common.cards import fmt_ci, md_table, render_model_card

MODEL_LABELS = {
    "prior": "Base rate",
    "logistic_regression": "Logistic regression",
    "xgboost": "XGBoost (shipped VAEP)",
    "neural": "Transformer (this card)",
    "blend": "Average of XGBoost and transformer",
}
TARGET_LABELS = {"scores": "P(score within the horizon)", "concedes": "P(concede within the horizon)"}


def _metric_rows(block: dict[str, Any]) -> list[list[str]]:
    return [
        [
            label,
            *(fmt_ci(block["ci"][m][k]) for k in ("log_loss", "brier", "ece")),
            f"{block['point'][m]['auc']:.4f}",
            f"{block['skill'][m]:+.1%}",
        ]
        for m, label in MODEL_LABELS.items()
    ]


def _paired_rows(tg: dict[str, Any]) -> list[list[str]]:
    rows = []
    for t, block in tg.items():
        for p in block["paired"]:
            rows.append(
                [
                    TARGET_LABELS[t],
                    f"{MODEL_LABELS[p['model']]} minus {MODEL_LABELS[p['baseline']].lower()}",
                    p["metric"].replace("_", " "),
                    f"{p['estimate']:+.5f} [{p['lo']:+.5f}, {p['hi']:+.5f}]",
                    "yes" if p["excludes_zero"] else "no",
                ]
            )
    return rows


def _curve_rows(curves: dict[str, Any], target: str) -> list[list[Any]]:
    return [
        [a["n_matches"], f"{a['mean']:.5f} ({a['sd']:.5f})", f"{b['mean']:.5f} ({b['sd']:.5f})"]
        for a, b in zip(curves["xgboost"][target], curves["neural"][target])
    ]


def _cost_rows(cost: dict[str, Any]) -> list[list[Any]]:
    return [
        [
            r["fold"],
            f"{r['xgboost_seconds']:.0f}",
            f"{r['neural_seconds']:.0f}",
            r["neural_epochs"],
            f"{r['neural_best_val_loss']:.5f}",
        ]
        for r in cost["per_fold"]
    ]


def _verdict(summary: dict[str, Any]) -> str:
    d = summary["decision"]
    diffs = d["differences"]
    return (
        f"Decision: {d['verdict']}. Log-loss difference, network minus XGBoost: "
        f"scoring {diffs['scores']['estimate']:+.5f} [{diffs['scores']['lo']:+.5f}, {diffs['scores']['hi']:+.5f}], "
        f"conceding {diffs['concedes']['estimate']:+.5f} [{diffs['concedes']['lo']:+.5f}, {diffs['concedes']['hi']:+.5f}]."
    )


def render_report(summary: dict[str, Any]) -> str:
    ctx, tg, cost = summary["context"], summary["targets"], summary["cost"]
    lines = [
        "# Neural action value: benchmark against boosted VAEP",
        "",
        f"Same actions, labels and {ctx['folds']} match folds as the shipped VAEP; every prediction is out of fold. "
        f"Aggregates only. Intervals are 95%, from a match-level cluster bootstrap ({ctx['n_boot']} resamples of whole matches), "
        "and every model is scored on the same resamples.",
        "",
        f"- Scope: {ctx['scope']}; {ctx['n_actions']} actions in {ctx['n_matches']} matches; {ctx['n_features']} features read as three action tokens and one context token.",
        f"- Network: {cost['neural_parameters']} parameters, {ctx['net']['layers']} attention blocks of width {ctx['net']['d_model']}, two outputs from one shared trunk.",
        f"- Rule, fixed before the run: {ctx['rule']}.",
        "",
        _verdict(summary),
        "",
    ]
    for t, block in tg.items():
        lines += [
            f"## {TARGET_LABELS[t]}",
            "",
            f"Base rate {block['base_rate']:.4f}. Skill is the log-loss reduction against the base rate.",
            "",
            *md_table(["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"], _metric_rows(block)),
            "",
            f"Per-fold log loss, XGBoost: {', '.join(f'{v:.5f}' for v in block['per_fold']['xgboost'])}.",
            "",
            f"Per-fold log loss, network: {', '.join(f'{v:.5f}' for v in block['per_fold']['neural'])}.",
            "",
            f"![calibration]({t}_calibration.png)",
            "",
        ]
    lines += [
        "## Paired differences",
        "",
        "Negative favours the first model. Same resampled matches for both.",
        "",
        *md_table(
            ["Target", "Comparison", "Metric", "Difference [95% CI]", "Interval excludes zero"], _paired_rows(tg)
        ),
        "",
        "## Learning curves",
        "",
        "Held-out log loss on one fold against the number of training matches (mean of random subsets, SD in brackets).",
        "",
        "![learning curve](learning_curve.png)",
        "",
        "Scoring:",
        "",
        *md_table(["Matches", "XGBoost", "Network"], _curve_rows(summary["learning_curve"], "scores")),
        "",
        "Conceding:",
        "",
        *md_table(["Matches", "XGBoost", "Network"], _curve_rows(summary["learning_curve"], "concedes")),
        "",
        "## Training cost",
        "",
        f"Wall-clock seconds on this machine's CPU ({ctx['threads']} threads); XGBoost covers both targets. Mean: XGBoost {cost['xgboost_seconds_mean']:.0f} s, "
        f"network {cost['neural_seconds_mean']:.0f} s ({cost['ratio']:.0f} times as long, about {cost['neural_epochs_mean']:.1f} epochs).",
        "",
        *md_table(["Fold", "XGBoost s", "Network s", "Epochs", "Best validation loss"], _cost_rows(cost)),
        "",
    ]
    return "\n".join(lines)


def build_card(summary: dict[str, Any], manifest: dict[str, Any] | None = None) -> str:
    ctx, tg, cost = summary["context"], summary["targets"], summary["cost"]
    d = summary["decision"]
    lc = summary["learning_curve"]
    last_x, last_n = lc["xgboost"]["scores"][-1], lc["neural"]["scores"][-1]
    first_x, first_n = lc["xgboost"]["scores"][0], lc["neural"]["scores"][0]
    model_id = manifest["model_id"] if manifest else "see exports/nn/manifest.json"
    card = {
        "title": "Neural action value (small transformer, benchmarked against boosted VAEP)",
        "summary": (
            "A small transformer over the last three actions and a context token that predicts the same two labels as VAEP (score and concede within the next "
            f"{ctx['horizon']} actions), trained on the same folds. It exists to answer one question: does deep learning help on one season of event data? "
            f"{_verdict(summary)} Training took {cost['ratio']:.0f} times as long as the boosted models."
        ),
        "details": [
            f"Model id `{model_id}`. {'Shipped through ONNX.' if d['ship_network'] else 'Not shipped: the product keeps the boosted VAEP models. The ONNX export is tested on synthetic data and runs only when the network wins.'}",
            f"{cost['neural_parameters']} parameters: a linear map per action token, a context token for the period, clock and score, {ctx['net']['layers']} pre-norm self-attention blocks (width {ctx['net']['d_model']}, {ctx['net']['heads']} heads), and a small head reading the current action, the context and the mean token. One trunk, two logits (multi-task).",
            f"Training: AdamW with a one-cycle schedule, up to {ctx['train']['max_epochs']} epochs, early stopping on about one training match in {ctx['train']['validation_share']} (never a test-fold match), fixed seeds, standardiser fitted on training matches only.",
            "Inputs are exactly the 117 numbers the boosted model reads, regrouped into tokens, so any difference comes from the architecture and not from extra information.",
        ],
        "intended_use": [
            "A benchmark, to say with evidence whether a neural model earns its cost here. Not a replacement for the boosted VAEP unless the decision above says so.",
            "Not for scoring individual players on its own: it is a probability model for game states.",
        ],
        "data": [
            f"StatsBomb Open Data, Premier League 2015/16 only (scope `{ctx['scope']}`): {ctx['n_actions']} actions in {ctx['n_matches']} matches.",
            "The folds, the labels and the actions are the VAEP ones (configs/vaep.yaml, ml/vaep).",
        ],
        "tables": [
            {
                "heading": "Out-of-fold metrics: scoring",
                "note": "95% cluster-bootstrap intervals. Skill: log-loss reduction against the base rate.",
                "header": ["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"],
                "rows": _metric_rows(tg["scores"]),
            },
            {
                "heading": "Out-of-fold metrics: conceding",
                "note": "Same layout.",
                "header": ["Model", "Log loss", "Brier", "ECE", "AUC", "Skill"],
                "rows": _metric_rows(tg["concedes"]),
            },
            {
                "heading": "Paired differences",
                "note": "Negative favours the first model. The rule uses the log-loss rows against XGBoost.",
                "header": ["Target", "Comparison", "Metric", "Difference [95% CI]", "Interval excludes zero"],
                "rows": _paired_rows(tg),
            },
            {
                "heading": "Learning curve: scoring (held-out log loss)",
                "note": "One fold held out; models trained on a share of the other folds' matches.",
                "header": ["Matches", "XGBoost", "Network"],
                "rows": _curve_rows(lc, "scores"),
            },
            {
                "heading": "Training cost",
                "note": f"Seconds per fold on CPU ({ctx['threads']} threads).",
                "header": ["Fold", "XGBoost s", "Network s", "Epochs", "Best validation loss"],
                "rows": _cost_rows(cost),
            },
        ],
        "figures": [
            ("Scoring calibration", "scores_calibration.png"),
            ("Conceding calibration", "concedes_calibration.png"),
            ("Learning curves", "learning_curve.png"),
        ],
        "limitations": [
            "One season, 380 matches. With the smallest training share the network scores "
            f"{first_n['mean']:.5f} against {first_x['mean']:.5f} for XGBoost; with all training matches {last_n['mean']:.5f} against {last_x['mean']:.5f}. "
            "A larger corpus could change the ranking; this card does not claim it would not.",
            "The hyperparameters of both models are fixed in the config and were not searched on these folds. A tuned network could do better.",
            "A sequence of three actions is short; the design follows VAEP so the comparison is like for like. Longer histories were not tried.",
            "Training seconds depend on the machine and thread count; read the ratio, not the absolute figure.",
        ],
        "licence": [
            "This card holds aggregate numbers only. No StatsBomb events, actions or player rows are committed (docs/DATA_LICENCES.md).",
        ],
    }
    return render_model_card(card)
