"""Season-half vectors for the same-player retrieval benchmark.

The Similar page ranks players by the z-scored per-90 vector of a whole season. To ask "does the ranking
find the same player again?" each player's season is cut into two halves (the parity of the player's own
match number, by date, the split the shrinkage model and the pipeline's reliability use) and a vector is
built from each half with the same recipe as the pipeline: per-90 of the half, then z-scored with the mean
and standard deviation of the whole season's per-90 values in the position group.

Everything is read from aggregate per-match counts and the exported vectors; nothing here is written to disk.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from ml.shrinkage.data import add_halves


@dataclass(frozen=True)
class GroupHalves:
    """One position group: row i of every array is the same player-season."""

    group: str
    dims: list[str]
    key_mask: np.ndarray  # (d,) True for the dimensions the Similar page weights up
    player_ids: np.ndarray
    minutes: np.ndarray  # (n, 2) minutes in half 0 and half 1
    z_full: np.ndarray  # (n, d) the exported season vector
    z_half: np.ndarray  # (n, 2, d) the two half vectors, z-scored against the season distribution
    reconstruction_error: float  # max |recomputed season z - exported season z|


def load_dims(parquet_dir: Path) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    dims = json.loads((parquet_dir / "vector_dims.json").read_text(encoding="utf-8"))
    keys_path = parquet_dir / "vector_key_dims.json"
    keys = json.loads(keys_path.read_text(encoding="utf-8")) if keys_path.exists() else {g: [] for g in dims}
    return dims, keys


def _per_half_totals(
    matches: pd.DataFrame, counts: pd.DataFrame, metric_ids: list[str]
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Minutes and metric totals per (player, half), metrics as columns (absent counts are zero)."""
    m = add_halves(matches)[["player_id", "match_id", "minutes", "half"]]
    minutes = (
        m.groupby(["player_id", "half"])["minutes"]
        .sum()
        .unstack(fill_value=0.0)
        .reindex(columns=[0, 1], fill_value=0.0)
    )
    c = counts[counts["metric_id"].isin(metric_ids)].merge(
        m[["player_id", "match_id", "half"]], on=["player_id", "match_id"]
    )
    totals = (
        c.groupby(["player_id", "half", "metric_id"])["total"]
        .sum()
        .unstack(fill_value=0.0)
        .reindex(columns=metric_ids, fill_value=0.0)
    )
    return minutes, totals


def build_group_halves(
    group: str,
    dims: list[str],
    key_dims: list[str],
    vectors: pd.DataFrame,
    matches: pd.DataFrame,
    counts: pd.DataFrame,
    comp_season: str,
) -> GroupHalves | None:
    """Half vectors for one group, for the players that have an exported season vector."""
    rows = vectors[(vectors["position_group"] == group) & (vectors["comp_season"] == comp_season)].sort_values(
        "player_id"
    )
    if rows.empty:
        return None
    ids = rows["player_id"].to_numpy()
    z_full = np.vstack([np.asarray(v, dtype=float) for v in rows["z"]])
    minutes_df, totals = _per_half_totals(matches, counts, dims)
    season_minutes = matches.groupby("player_id")["minutes"].sum()
    # Season per-90 from the same counts, used for the group's mean and standard deviation.
    season_totals = totals.groupby(level="player_id").sum().reindex(ids)
    season_minutes = season_minutes.reindex(ids)
    per90 = season_totals.to_numpy() * 90.0 / season_minutes.to_numpy()[:, None]
    mean, sd = per90.mean(axis=0), per90.std(axis=0)
    safe_sd = np.where(sd == 0, 1.0, sd)
    recon = np.where(sd == 0, 0.0, (per90 - mean) / safe_sd)
    err = float(np.abs(recon - z_full).max())
    halves = np.zeros((len(ids), 2, len(dims)))
    mins = np.zeros((len(ids), 2))
    for h in (0, 1):
        hm = minutes_df[h].reindex(ids).fillna(0.0).to_numpy()
        ht = totals.xs(h, level="half").reindex(ids).fillna(0.0).to_numpy()
        with np.errstate(divide="ignore", invalid="ignore"):
            p = np.where(hm[:, None] > 0, ht * 90.0 / hm[:, None], 0.0)
        halves[:, h, :] = np.where(sd == 0, 0.0, (p - mean) / safe_sd)
        mins[:, h] = hm
    return GroupHalves(
        group=group,
        dims=dims,
        key_mask=np.array([d in key_dims for d in dims]),
        player_ids=ids,
        minutes=mins,
        z_full=z_full,
        z_half=halves,
        reconstruction_error=err,
    )


def eligible(g: GroupHalves, min_half_minutes: float) -> GroupHalves:
    """Keep the players with at least `min_half_minutes` in each half."""
    keep = (g.minutes >= min_half_minutes).all(axis=1)
    return GroupHalves(
        group=g.group,
        dims=g.dims,
        key_mask=g.key_mask,
        player_ids=g.player_ids[keep],
        minutes=g.minutes[keep],
        z_full=g.z_full[keep],
        z_half=g.z_half[keep],
        reconstruction_error=g.reconstruction_error,
    )
