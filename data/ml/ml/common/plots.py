"""Reliability diagrams (with confidence bands) and learning curves, drawn from aggregate tables."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

PALETTE = ["#1f77b4", "#d95f02", "#2ca02c", "#7570b3", "#666666"]


def plot_reliability(models: Mapping[str, Mapping[str, Any]], path: str | Path, title: str, n_label: int) -> None:
    """Mean predicted vs observed rate per equal-count bin; vertical bars are Wilson 95% intervals."""
    fig, ax = plt.subplots(figsize=(5.8, 5.8), dpi=130)
    top = max(
        max(r["mean_pred"], r["observed"], r.get("hi", 0.0)) for body in models.values() for r in body["calibration"]
    )
    lim = min(1.0, top * 1.08)
    ax.plot([0, lim], [0, lim], color="#888", linestyle="--", linewidth=1, label="perfect")
    for i, (name, body) in enumerate(models.items()):
        cal = body["calibration"]
        xs = [r["mean_pred"] for r in cal]
        ys = [r["observed"] for r in cal]
        colour = PALETTE[i % len(PALETTE)]
        if "lo" in cal[0]:
            yerr = [[y - r["lo"] for y, r in zip(ys, cal)], [r["hi"] - y for y, r in zip(ys, cal)]]
            ax.errorbar(xs, ys, yerr=yerr, color=colour, alpha=0.35, linestyle="none", capsize=2, linewidth=1)
        ax.plot(xs, ys, marker="o", markersize=4, linewidth=1.4, color=colour, label=name)
    ax.set_xlabel("Mean predicted probability (equal-count bin)")
    ax.set_ylabel("Observed rate (bars: 95% Wilson interval)")
    ax.set_title(f"{title} (n={n_label})")
    ax.legend(loc="upper left", fontsize=8)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)


def plot_learning_curve(
    curves: Mapping[str, Sequence[Mapping[str, Any]]],
    path: str | Path,
    title: str,
    ylabel: str,
    reference: Mapping[str, float] | None = None,
) -> None:
    """Held-out score against the number of training matches; the band is one standard deviation."""
    fig, ax = plt.subplots(figsize=(6.4, 4.4), dpi=130)
    for i, (name, rows) in enumerate(curves.items()):
        xs = [r["n_matches"] for r in rows]
        mean = [r["mean"] for r in rows]
        sd = [r["sd"] for r in rows]
        colour = PALETTE[i % len(PALETTE)]
        ax.plot(xs, mean, marker="o", markersize=4, linewidth=1.4, color=colour, label=name)
        ax.fill_between(
            xs, [m - s for m, s in zip(mean, sd)], [m + s for m, s in zip(mean, sd)], color=colour, alpha=0.15
        )
    for j, (name, value) in enumerate((reference or {}).items()):
        ax.axhline(value, color=PALETTE[(len(curves) + j) % len(PALETTE)], linestyle="--", linewidth=1, label=name)
    ax.set_xlabel("Training matches")
    ax.set_ylabel(ylabel)
    ax.set_title(title)
    ax.legend(fontsize=8)
    ax.grid(alpha=0.25)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
