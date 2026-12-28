"""Is VAEP per 90 more stable than xT per 90? Split-half reliability on the same footing as the pipeline's.

A player's matches are numbered by date; odd and even matches are two halves. Per-90 values per half are
correlated across outfield players with enough minutes in both halves (the pipeline's rule), and the correlation is
stepped up with Spearman-Brown to the full season. Players are resampled together for every metric, so the
difference between two reliabilities has a paired interval. VAEP is compared both in total and on passes and
carries only, which is the same action set xT covers.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.xt.grid import cell_index

from .actions import ACTION_GROUPS, SUCCESS, TYPE_ID, group_of_type_id

MOVE_IDS = [TYPE_ID[t] for t in ACTION_GROUPS["pass"] + ACTION_GROUPS["carry"]]
CARRY_ID = TYPE_ID["carry"]


def xt_added(actions: pd.DataFrame, grid_path: Path) -> np.ndarray:
    """xT of the end cell minus the start cell for completed passes and carries; 0 for failed passes; NaN elsewhere."""
    grid = json.loads(grid_path.read_text(encoding="utf-8"))
    flat = np.asarray(grid["values"], dtype=float).ravel()
    t = actions["type_id"].to_numpy()
    move = np.isin(t, MOVE_IDS)
    value = (
        flat[cell_index(actions["end_x"].to_numpy(), actions["end_y"].to_numpy())]
        - flat[cell_index(actions["x"].to_numpy(), actions["y"].to_numpy())]
    )
    failed_pass = move & (t != CARRY_ID) & (actions["result"].to_numpy() != SUCCESS)
    return np.where(failed_pass, 0.0, np.where(move, value, np.nan))


def player_halves(player_match: pd.DataFrame, matches: pd.DataFrame) -> pd.DataFrame:
    """player_id, match_id, minutes, half (0 or 1) for matches with minutes, numbered by date then id."""
    pm = player_match[player_match["minutes"] > 0].merge(matches[["match_id", "match_date"]], on="match_id")
    pm = pm.sort_values(["player_id", "match_date", "match_id"])
    pm["half"] = pm.groupby("player_id").cumcount() % 2
    return pm[["player_id", "match_id", "minutes", "half"]]


def season_group(player_match: pd.DataFrame) -> pd.Series:
    """Season position group of each player: the group with the most minutes (the pipeline's rule)."""
    pm = player_match[player_match["minutes"] > 0]
    by = pm.groupby(["player_id", "position_group"])["minutes"].sum().reset_index()
    return (
        by.sort_values(["player_id", "minutes", "position_group"], ascending=[True, False, True])
        .drop_duplicates("player_id")
        .set_index("player_id")["position_group"]
    )


def half_values(
    actions: pd.DataFrame, values: dict[str, np.ndarray], halves: pd.DataFrame, min_half_minutes: float
) -> pd.DataFrame:
    """One row per eligible player: per-90 of each named value in each half."""
    frame = actions[["match_id", "player_id"]].copy()
    for name, v in values.items():
        frame[name] = v
    per_match = frame[frame["player_id"] >= 0].groupby(["player_id", "match_id"], as_index=False)[list(values)].sum()
    joined = halves.merge(per_match, on=["player_id", "match_id"], how="left").fillna({k: 0.0 for k in values})
    minutes = joined.pivot_table(index="player_id", columns="half", values="minutes", aggfunc="sum")
    out = pd.DataFrame(index=minutes.index)
    for name in values:
        tot = joined.pivot_table(index="player_id", columns="half", values=name, aggfunc="sum")
        out[f"{name}_0"] = tot[0] * 90.0 / minutes[0]
        out[f"{name}_1"] = tot[1] * 90.0 / minutes[1]
    out["m0"], out["m1"] = minutes[0], minutes[1]
    return out[(out["m0"] >= min_half_minutes) & (out["m1"] >= min_half_minutes)]


def _r(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.corrcoef(a, b)[0, 1])


def spearman_brown(r: float) -> float:
    return 2 * r / (1 + r)


def reliability_report(
    halves_frame: pd.DataFrame, names: list[str], n_boot: int, seed: int, pairs: list[tuple[str, str]]
) -> dict[str, Any]:
    """r_half and the full-season r per value, with player-resampled 95% intervals, and paired differences."""
    arrays = {n: (halves_frame[f"{n}_0"].to_numpy(), halves_frame[f"{n}_1"].to_numpy()) for n in names}
    n = len(halves_frame)
    rng = np.random.default_rng(seed)
    draws = {name: np.empty(n_boot) for name in names}
    for b in range(n_boot):
        pick = rng.integers(0, n, n)
        for name, (a0, a1) in arrays.items():
            draws[name][b] = _r(a0[pick], a1[pick])
    out: dict[str, Any] = {"n_players": int(n), "metrics": {}, "paired": []}
    for name, (a0, a1) in arrays.items():
        r = _r(a0, a1)
        lo, hi = np.nanpercentile(draws[name], [2.5, 97.5])
        out["metrics"][name] = {"r_half": r, "lo": float(lo), "hi": float(hi), "r_season": spearman_brown(r)}
    for model, base in pairs:
        diff = draws[model] - draws[base]
        lo, hi = np.nanpercentile(diff, [2.5, 97.5])
        out["paired"].append(
            {
                "model": model,
                "baseline": base,
                "estimate": out["metrics"][model]["r_half"] - out["metrics"][base]["r_half"],
                "lo": float(lo),
                "hi": float(hi),
                "excludes_zero": bool(lo > 0 or hi < 0),
            }
        )
    return out


def reliability_vs_xt(
    actions: pd.DataFrame,
    vaep: np.ndarray,
    player_match: pd.DataFrame,
    matches: pd.DataFrame,
    grid_path: Path,
    min_half_minutes: float,
    n_boot: int,
    seed: int,
) -> dict[str, Any]:
    xt = xt_added(actions, grid_path)
    group = group_of_type_id(actions["type_id"].to_numpy())
    move_vaep = np.where(np.isin(group, ["pass", "carry"]), vaep, 0.0)
    halves = player_halves(player_match, matches)
    pos = season_group(player_match)
    values = {"vaep": vaep, "vaep_pass_carry": move_vaep, "xt_added": np.nan_to_num(xt, nan=0.0)}
    frame = half_values(actions, values, halves, min_half_minutes)
    frame = frame[frame.index.map(lambda p: pos.get(p, "GK") != "GK")]
    report = reliability_report(
        frame, list(values), n_boot, seed, [("vaep", "xt_added"), ("vaep_pass_carry", "xt_added")]
    )
    return report
