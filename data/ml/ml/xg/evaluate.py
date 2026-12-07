"""Held-out evaluation: log loss, Brier, AUC and calibration against StatsBomb's own xG.

Design position: the report carries aggregates only (metrics and per-bin means), never
shot rows, so it can be committed without redistributing StatsBomb data (licence posture,
docs/DATA_LICENCES.md). StatsBomb's xG is a benchmark here, not a feature: it is never an
input to either model.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score  # noqa: E402

CALIBRATION_BINS = 10
EPS = 1e-12


def metrics(y: np.ndarray, p: np.ndarray) -> dict[str, float]:
    p = np.clip(p, EPS, 1 - EPS)
    return {
        "log_loss": float(log_loss(y, p)),
        "brier": float(brier_score_loss(y, p)),
        "auc": float(roc_auc_score(y, p)),
        "mean_pred": float(p.mean()),
        "goal_rate": float(np.mean(y)),
    }


def calibration_table(y: np.ndarray, p: np.ndarray, bins: int = CALIBRATION_BINS) -> list[dict[str, float]]:
    """Equal-count bins by predicted probability: mean predicted vs observed goal rate."""
    order = np.argsort(p, kind="stable")
    rows = []
    for chunk in np.array_split(order, bins):
        if len(chunk) == 0:
            continue
        rows.append(
            {
                "n": int(len(chunk)),
                "mean_pred": float(p[chunk].mean()),
                "observed": float(y[chunk].mean()),
            }
        )
    return rows


def evaluate_all(y: np.ndarray, preds: dict[str, np.ndarray]) -> dict[str, Any]:
    return {
        "n_shots": int(len(y)),
        "models": {
            name: {"metrics": metrics(y, p), "calibration": calibration_table(y, p)}
            for name, p in preds.items()
        },
    }


def plot_calibration(result: dict[str, Any], path: str | Path) -> None:
    fig, ax = plt.subplots(figsize=(5.5, 5.5), dpi=130)
    ax.plot([0, 0.6], [0, 0.6], color="#888", linestyle="--", linewidth=1, label="perfect")
    for name, body in result["models"].items():
        cal = body["calibration"]
        ax.plot(
            [r["mean_pred"] for r in cal],
            [r["observed"] for r in cal],
            marker="o",
            markersize=4,
            linewidth=1.4,
            label=name,
        )
    ax.set_xlabel("Mean predicted xG (decile bin)")
    ax.set_ylabel("Observed goal rate")
    ax.set_title(f"xG calibration, held-out matches (n={result['n_shots']})")
    ax.legend(loc="upper left", fontsize=8)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def render_markdown(result: dict[str, Any], context: dict[str, Any]) -> str:
    lines = [
        "# xG model evaluation",
        "",
        "Held-out matches only (split by match, seeded). Numbers only: no shot rows.",
        "",
        f"- Scope: {context['scope']}",
        f"- Shots (excl. penalties): train {context['n_train']}, valid {context['n_valid']}, test {context['n_test']}",
        f"- Matches: train {context['m_train']}, valid {context['m_valid']}, test {context['m_test']}",
        f"- Penalty constant (empirical conversion, {context['n_penalties_train']} training penalties): {context['penalty_rate']:.3f}",
        f"- Shipped model (lowest held-out log loss among own models): **{context['winner']}**",
        "",
        "| Model | Log loss | Brier | AUC | Mean pred | Goal rate |",
        "|---|---|---|---|---|---|",
    ]
    for name, body in result["models"].items():
        m = body["metrics"]
        lines.append(
            f"| {name} | {m['log_loss']:.4f} | {m['brier']:.4f} | {m['auc']:.4f} | {m['mean_pred']:.4f} | {m['goal_rate']:.4f} |"
        )
    lines += ["", "![calibration](calibration.png)", ""]
    for name, body in result["models"].items():
        lines += [f"## Calibration: {name}", "", "| Bin | n | Mean predicted | Observed |", "|---|---|---|---|"]
        for i, r in enumerate(body["calibration"], 1):
            lines.append(f"| {i} | {r['n']} | {r['mean_pred']:.4f} | {r['observed']:.4f} |")
        lines.append("")
    return "\n".join(lines)
