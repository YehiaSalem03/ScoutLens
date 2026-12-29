"""`python -m ml similarity speed`: what speed on the ball does to finding a player again.

The API adds it to the Similar page's score as one more dimension beside the noise-whitened vector:
the player's figure as a z-score within his group, divided by the noise standard deviation of that
z-score (half-to-half differences). This reruns the retrieval benchmark with and without it, on the
same player folds, and writes a short report. It exports nothing and changes no decision.

The definition is packages/shared/src/ball-speed.ts; a test holds the two together.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import pandas as pd

from ml.common.bootstrap import bootstrap_draws, paired_difference

from . import benchmark, scorers
from .data import GroupHalves

MIN_CARRY_METRES = 10
MIN_CARRY_SECONDS = 2
QUANTILE = 0.75
MIN_CARRIES = 20
MIN_HALF_CARRIES = 10
METRES_PER_X = 105 / 120
METRES_PER_Y = 68 / 80

# The multiples of the dimension tried: 0 is the score without speed, 1 is what the API does.
WEIGHTS = (0.0, 0.5, 1.0, 1.5, 2.0)
SHIPPED = 1.0
KS = (1, 5)


def carry_figures(events: str, halves: pd.DataFrame) -> tuple[pd.Series, pd.DataFrame]:
    """Each player's figure in metres a second over the season, and in each half (NaN under the carry bars).

    `events` is a parquet glob; `halves` is (player_id, match_id, half) for one competition-season, and
    only its matches are read.
    """
    con = duckdb.connect()
    con.register("halves", halves)
    carries = f"""
        WITH stepped AS (
          SELECT match_id, player_id, type, t_ms, x, y, end_x, end_y,
                 lead(t_ms) OVER (PARTITION BY match_id, period ORDER BY idx) AS next_ms
          FROM read_parquet('{events}')
          WHERE match_id IN (SELECT match_id FROM halves)
        ), carries AS (
          SELECT match_id, player_id,
                 sqrt(((end_x - x) * {METRES_PER_X}) ^ 2 + ((end_y - y) * {METRES_PER_Y}) ^ 2) AS metres,
                 (next_ms - t_ms) / 1000.0 AS seconds
          FROM stepped WHERE type = 'Carry'
        ), counted AS (
          SELECT match_id, player_id, metres / seconds AS speed
          FROM carries WHERE seconds >= {MIN_CARRY_SECONDS} AND metres >= {MIN_CARRY_METRES}
        )"""
    try:
        season = con.execute(
            f"""{carries}
            SELECT player_id, quantile_cont(speed, {QUANTILE}) AS figure
            FROM counted GROUP BY player_id HAVING count(*) >= {MIN_CARRIES}"""
        ).df()
        by_half = con.execute(
            f"""{carries}
            SELECT c.player_id, h.half, quantile_cont(c.speed, {QUANTILE}) AS figure
            FROM counted c JOIN halves h ON h.player_id = c.player_id AND h.match_id = c.match_id
            GROUP BY c.player_id, h.half HAVING count(*) >= {MIN_HALF_CARRIES}"""
        ).df()
    finally:
        con.close()
    wide = by_half.pivot(index="player_id", columns="half", values="figure").reindex(columns=[0, 1])
    return season.set_index("player_id")["figure"], wide


def speed_ranks(
    g: GroupHalves, figure: pd.Series, halves: pd.DataFrame, seed: int, folds: int
) -> tuple[dict[float, np.ndarray], float]:
    """1-based rank of each player's other half for every weight, and the group's noise sd of the z-score.

    As the benchmark: the whitening is fitted on the other folds' players, and so is the noise sd of
    speed. A player with no figure has 0, the group's mean.
    """
    season = figure.reindex(g.player_ids)
    z = ((halves.reindex(g.player_ids) - season.mean()) / season.std(ddof=0)).to_numpy(dtype=float)
    swing = g.z_half[:, 0] - g.z_half[:, 1]
    n = len(g.player_ids)
    fold = benchmark._player_folds(n, folds, seed)
    ranks = {w: np.zeros((n, 2), dtype=int) for w in WEIGHTS}
    noise: list[float] = []
    for f in range(folds):
        held = fold == f
        train = ~held
        root = scorers.noise_root(scorers.Training(g.z_full[train], swing[train], g.key_mask))
        diff = z[train, 0] - z[train, 1]
        diff = diff[~np.isnan(diff)]
        sigma = float(np.sqrt((diff**2).mean() / 2))
        noise.append(sigma)
        for side in (0, 1):
            query = g.z_half[held, side] @ root
            gallery = g.z_half[:, 1 - side] @ root
            for w in WEIGHTS:
                a = np.nan_to_num(z[held, side] / sigma) * w
                b = np.nan_to_num(z[:, 1 - side] / sigma) * w
                scores = scorers._cosine(np.c_[query, a], np.c_[gallery, b])
                true = scores[np.arange(held.sum()), np.flatnonzero(held)]
                ranks[w][held, side] = 1 + (scores > true[:, None] + 1e-12).sum(1)
    return ranks, float(np.mean(noise))


def evaluate(
    groups: list[GroupHalves], figure: pd.Series, halves: pd.DataFrame, seed: int, folds: int, n_boot: int
) -> dict[str, Any]:
    """Pooled and per-group recall with and without speed. Goalkeepers have no figure and are left out."""
    outfield = [g for g in groups if g.group != "GK"]
    pooled: dict[float, list[np.ndarray]] = {w: [] for w in WEIGHTS}
    cluster: list[int] = []
    per_group: dict[str, Any] = {}
    for i, g in enumerate(outfield):
        ranks, noise = speed_ranks(g, figure, halves, seed + i, folds)
        for w in WEIGHTS:
            pooled[w].append(ranks[w].reshape(-1))
        cluster += [i * 10000 + int(p) for p in g.player_ids for _ in (0, 1)]
        per_group[g.group] = {
            "n_players": int(len(g.player_ids)),
            "without_figure": int(figure.reindex(g.player_ids).isna().sum()),
            "noise_sd": noise,
            **{f"recall@{k}": [float((ranks[w] <= k).mean()) for w in (0.0, SHIPPED)] for k in KS},
        }

    all_ranks = {str(w): np.concatenate(v) for w, v in pooled.items()}
    ids = np.array(cluster)
    zeros = np.zeros(len(ids))
    baseline, shipped = str(0.0), str(SHIPPED)
    recall: dict[str, Any] = {}
    for k in KS:
        hits = {w: (r <= k).astype(float) for w, r in all_ranks.items()}
        draws = bootstrap_draws(zeros, hits, ids, n_boot, 1, {"recall": lambda y, p: float(p.mean())})
        point = {w: {"recall": float(h.mean())} for w, h in hits.items()}
        recall[f"recall@{k}"] = {
            "without": point[baseline]["recall"],
            "with": point[shipped]["recall"],
            "paired": paired_difference(draws, point, shipped, baseline, "recall"),
            "by_weight": {w: point[w]["recall"] for w in all_ranks},
        }
    return {"n_players": int(len(ids) // 2), "recall": recall, "per_group": per_group}


def render(result: dict[str, Any]) -> str:
    """The report: the two recalls, their paired difference, and what follows from them."""
    lines = [
        "# Speed on the ball in the similarity score",
        "",
        f"Same-player retrieval on {result['n_players']} outfield players (goalkeepers have no figure):",
        "how often a player's other half-season is found from one half, with the noise-whitened score",
        "alone and with speed on the ball beside it.",
        "",
        "| | without speed | with speed | difference (95% interval) |",
        "|---|---|---|---|",
    ]
    inconclusive = True
    for name, r in result["recall"].items():
        d = r["paired"]
        inconclusive = inconclusive and d["lo"] <= 0 <= d["hi"]
        lines.append(
            f"| {name} | {r['without']:.3f} | {r['with']:.3f} | {d['estimate']:+.3f} ({d['lo']:+.3f} to {d['hi']:+.3f}) |"
        )
    lines += [
        "",
        (
            "Both intervals include zero, so speed neither clearly helps nor hurts finding a player again."
            if inconclusive
            else "At least one interval excludes zero: read the table before repeating the conclusion."
        ),
        "It is in the score because pace is part of how a player plays, and the page says that it counts.",
        "",
        "## By position",
        "",
        "| group | players | without a figure | recall@1 without, with | recall@5 without, with |",
        "|---|---|---|---|---|",
    ]
    for group, g in result["per_group"].items():
        one, five = g["recall@1"], g["recall@5"]
        lines.append(
            f"| {group} | {g['n_players']} | {g['without_figure']} | {one[0]:.3f}, {one[1]:.3f} | {five[0]:.3f}, {five[1]:.3f} |"
        )
    weights = list(next(iter(result["recall"].values()))["by_weight"])
    lines += [
        "",
        "## Other weights, for reference",
        "",
        "The multiple of the dimension. 0 is no speed and 1 is what the API does; none was picked from this table.",
        "",
        "| | " + " | ".join(weights) + " |",
        "|---" * (len(weights) + 1) + "|",
    ]
    for name, r in result["recall"].items():
        lines.append(f"| {name} | " + " | ".join(f"{r['by_weight'][w]:.3f}" for w in weights) + " |")
    return "\n".join(lines) + "\n"


def run(
    groups: list[GroupHalves], events: Path, halves: pd.DataFrame, evaluate_cfg: dict[str, Any], reports: Path
) -> dict[str, Any]:
    figure, by_half = carry_figures((events / "**" / "*.parquet").as_posix(), halves)
    result = evaluate(groups, figure, by_half, evaluate_cfg["seed"], evaluate_cfg["folds"], evaluate_cfg["n_boot"])
    reports.mkdir(parents=True, exist_ok=True)
    (reports / "speed.md").write_text(render(result), encoding="utf-8")
    return result
