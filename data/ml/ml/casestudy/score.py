"""The protocol's scoring rules as pure functions on pandas frames.

Design position: nothing here reads a file or knows a player by name, so every rule can be checked by hand on a few
invented rows. Section numbers are those of docs/case-study/PROTOCOL.md. A "players" frame is indexed by player_id and
has `minutes` (before the freeze, over all clubs), `team_id` and `position_group`.
"""

from __future__ import annotations

import unicodedata
from collections.abc import Collection, Mapping, Sequence
from itertools import zip_longest
from typing import Any

import numpy as np
import pandas as pd

from ml.casestudy import rules
from ml.common.bootstrap import bootstrap_draws
from ml.xt.grid import cell_index

# A percentile is a ratio of small integers; this stops one that is exactly on the line falling a hair under it.
PERCENTILE_PLACES = 9
PERCENTILE_TOLERANCE = 1e-9


def percentiles(values: Sequence[float] | np.ndarray) -> np.ndarray:
    """(players below + half of ties, the player included) / pool x 100, for each value."""
    v = np.asarray(values, dtype=float)
    ordered = np.sort(v)
    below = np.searchsorted(ordered, v, side="left")
    ties = np.searchsorted(ordered, v, side="right") - below
    return (below + 0.5 * ties) / len(v) * 100.0 if len(v) else v


def player_table(season: pd.DataFrame) -> pd.DataFrame:
    """One row per player from the per-club rows: minutes summed, club = most minutes (ties: lower team_id)."""
    rows = season.sort_values(["player_id", "minutes", "team_id"], ascending=[True, False, True])
    first = rows.drop_duplicates("player_id").set_index("player_id")
    total = season.groupby("player_id")["minutes"].sum()
    return pd.DataFrame(
        {"minutes": total.reindex(first.index), "team_id": first["team_id"], "position_group": first["position_group"]}
    ).sort_index()


def eligible(players: pd.DataFrame, min_minutes: float) -> pd.DataFrame:
    """Section 3: enough minutes before the freeze and a position group."""
    return players[(players["minutes"] >= min_minutes) & players["position_group"].isin(rules.GROUPS)]


def metric_percentiles(players: pd.DataFrame, season_metric: pd.DataFrame) -> pd.DataFrame:
    """Each player's value and percentile on the key metrics of the group, ranked among `players`.

    A value is in the pool when the frozen build gave it a percentile, so the attempt bars of the rates are already
    applied. A pool under MIN_POOL_SIZE gives no percentile. Columns: player_id, metric_id, value, stored, percentile.
    """
    out = []
    for group, metrics in rules.KEY_METRICS.items():
        ids = players.index[players["position_group"] == group]
        for metric in metrics:
            column = "total" if metric in rules.RATES else "per90"
            rows = season_metric[(season_metric["metric_id"] == metric) & season_metric["player_id"].isin(ids)]
            frame = pd.DataFrame(
                {
                    "player_id": rows["player_id"].to_numpy(),
                    "metric_id": metric,
                    "position_group": group,
                    "value": rows[column].to_numpy(dtype=float),
                    "stored": rows["percentile"].to_numpy(dtype=float),
                }
            )
            pool = frame["stored"].notna() & frame["value"].notna()
            frame["percentile"] = np.nan
            if pool.sum() >= rules.MIN_POOL_SIZE:
                frame.loc[pool, "percentile"] = percentiles(frame.loc[pool, "value"].to_numpy())
            out.append(frame)
    return pd.concat(out, ignore_index=True)


def reconcile(table: pd.DataFrame) -> int:
    """Stop unless the recomputed percentiles are the frozen build's. Returns how many group and metric pairs agree."""
    n = 0
    for (group, metric), rows in table.groupby(["position_group", "metric_id"], sort=False):
        stored = rows["stored"].to_numpy(dtype=float)
        ours = rows["percentile"].to_numpy(dtype=float)
        same_nulls = np.array_equal(np.isnan(stored), np.isnan(ours))
        if not same_nulls or np.nanmax(np.abs(stored - ours), initial=0.0) > PERCENTILE_TOLERANCE:
            raise ValueError(
                f"recomputed percentiles differ from the frozen build for metric {metric} in group {group}"
            )
        n += 1
    return n


def scores(players: pd.DataFrame, table: pd.DataFrame) -> pd.Series:
    """Section 4: the average of the percentiles a player has, to 6 decimals. NaN with none."""
    mean = table.groupby("player_id")["percentile"].mean()
    return mean.reindex(players.index).round(6)


def order(values: pd.Series, minutes: pd.Series) -> list[int]:
    """Player ids, best first: value, then minutes (both descending), then player_id. No value, no place."""
    frame = pd.DataFrame(
        {"value": values.to_numpy(), "minutes": minutes.reindex(values.index).to_numpy(), "id": values.index.to_numpy()}
    )
    ranked = frame[frame["value"].notna()].sort_values(["value", "minutes", "id"], ascending=[False, False, True])
    return [int(i) for i in ranked["id"]]


def take_turns(first: Sequence[int], second: Sequence[int]) -> list[int]:
    """The combined shortlist: each list's 1st, then each one's 2nd, and so on. A name already on it is skipped."""
    out: dict[int, None] = {}
    for pair in zip_longest(first, second):
        out.update(dict.fromkeys(i for i in pair if i is not None))
    return list(out)


def totals(counts: pd.DataFrame, metric_id: str, ids: pd.Index) -> pd.Series:
    """A metric's total per player. The counts are sparse: no row means zero."""
    rows = counts[counts["metric_id"] == metric_id]
    return rows.groupby("player_id")["total"].sum().reindex(ids, fill_value=0.0).astype(float)


def goals(shots: pd.DataFrame, ids: pd.Index) -> pd.Series:
    """Every goal from a shot, penalties included."""
    scored = shots[shots["is_goal"].astype(bool)]
    return scored.groupby("player_id").size().reindex(ids, fill_value=0).astype(int)


def goals_assists(shots: pd.DataFrame, counts: pd.DataFrame, ids: pd.Index) -> pd.Series:
    return goals(shots, ids) + totals(counts, "assists", ids)


def danger_stopped(events: pd.DataFrame, grid: Mapping[str, Any]) -> pd.Series:
    """The threat each player stopped. `events` has player_id, type, outcome, x and y; `grid` is xt_grid.json.

    An action is worth the threat of its spot as the opponent sees it, since they attack the other way.
    """
    won = pd.Series(False, index=events.index)
    for kind, outcomes in rules.STOPS.items():
        mine = events["type"] == kind
        won |= mine if outcomes is None else mine & events["outcome"].isin(outcomes)
    sign = won.astype(float) - (events["type"] == rules.BEATEN).astype(float)
    counted = (sign != 0) & events[["player_id", "x", "y"]].notna().all(axis=1)
    rows = events[counted]
    pitch = grid["pitch"]
    cells = cell_index(
        pitch["length"] - rows["x"].to_numpy(dtype=float),
        pitch["width"] - rows["y"].to_numpy(dtype=float),
        grid["l"],
        grid["w"],
    )
    threat = np.asarray(grid["values"], dtype=float).ravel()[cells]
    return (sign[counted] * threat).groupby(rows["player_id"].astype(int)).sum()


def vaep_per90(
    minutes: pd.Series, counts: pd.DataFrame, without_shots: bool = False, danger: pd.Series | None = None
) -> pd.Series:
    """90 x VAEP / minutes, to 6 decimals. NaN for a player with no minutes.

    `danger` adds the danger stopped to the VAEP total; a player without any adds nothing.
    """
    value = totals(counts, "vaep", minutes.index)
    if without_shots:
        value = value - totals(counts, "vaep_shot", minutes.index)
    if danger is not None:
        value = value + danger.reindex(minutes.index, fill_value=0.0)
    return (90.0 * value / minutes.where(minutes > 0)).round(6)


# view -> (value, percentile, hit)
VIEW_COLUMNS = {
    "vaep": ("vaep90", "percentile", "hit"),
    "vaep_no_shots": ("vaep_no_shots90", "percentile_no_shots", "hit_no_shots"),
}
# The protocol's two views and the one added later. VIEW_COLUMNS stays the two: the type test reads all of it.
COLUMNS = {**VIEW_COLUMNS, rules.ADDED_VIEW: ("vaep_danger90", "percentile_danger", "hit_danger")}


def outcome(
    players: pd.DataFrame,
    peer_ids: Collection[int],
    after_minutes: pd.DataFrame,
    after_counts: pd.DataFrame,
    hit_line: float,
    danger: pd.Series | None = None,
) -> pd.DataFrame:
    """Section 5, for every player in `players`. Only those of `peer_ids` with enough minutes after are ranked.

    The view with danger stopped is scored only when `danger` is given.
    """
    minutes = after_minutes.groupby("player_id")["minutes"].sum().reindex(players.index, fill_value=0.0).astype(float)
    out = pd.DataFrame(index=players.index)
    out["minutes_after"] = minutes
    out["barely_played"] = minutes < rules.MIN_MINUTES_AFTER
    out["peer"] = out.index.isin(list(peer_ids)) & ~out["barely_played"]
    values = {
        "vaep": vaep_per90(minutes, after_counts),
        "vaep_no_shots": vaep_per90(minutes, after_counts, without_shots=True),
    }
    if danger is not None:
        values[rules.ADDED_VIEW] = vaep_per90(minutes, after_counts, danger=danger)
    for view, of_view in values.items():
        value, percentile, hit = COLUMNS[view]
        out[value] = of_view
        out[percentile] = np.nan
        for group in rules.GROUPS:
            mask = out["peer"] & (players["position_group"] == group)
            out.loc[mask, percentile] = percentiles(out.loc[mask, value].to_numpy())
        out[hit] = out[percentile].round(PERCENTILE_PLACES) >= hit_line
    return out


def rate_metric(y: np.ndarray, picked: np.ndarray) -> float:
    """Hits among the picks, over the picks."""
    n = picked.sum()
    return float((y * picked).sum() / n) if n > 0 else float("nan")


def pearson(a: np.ndarray, b: np.ndarray) -> float:
    if len(a) < 2 or np.ptp(a) == 0 or np.ptp(b) == 0:
        return float("nan")
    return float(np.corrcoef(a, b)[0, 1])


def rate_draws(
    y: np.ndarray, preds: Mapping[str, np.ndarray], clubs: np.ndarray, n_boot: int, seed: int
) -> tuple[dict[str, dict[str, float]], dict[str, dict[str, np.ndarray]]]:
    """(point, draws) of every rule's hit rate, all rules on the same resamples of whole clubs."""
    point = {name: {"rate": rate_metric(y, p)} for name, p in preds.items()}
    return point, bootstrap_draws(y, preds, clubs, n_boot, seed, {"rate": rate_metric})


def label(found: bool, hit: bool) -> str:
    """Section 9's two-way table."""
    if found:
        return "found_held_up" if hit else "found_not_held_up"
    return "missed" if hit else "not_found_not_contradicted"


def verdict(
    hits: int,
    baseline_hits: Mapping[str, int],
    random_p: float,
    needed: int,
    found: Sequence[int],
    missed: Sequence[int],
    differences: Mapping[str, tuple[float, float]],
) -> dict[str, Any]:
    """Section 8. `differences` holds the interval of ScoutLens minus each baseline."""
    beats_random = random_p < rules.ALPHA
    beats = {rule: hits > baseline_hits[rule] for rule in rules.BASELINES}
    passes = beats_random and all(beats.values())
    if not passes:
        headline = "no"
    elif not missed:
        headline = "yes"
    else:
        headline = "partly" if found else "not_these_three"
    unproven = [rule for rule in rules.BASELINES if passes and differences[rule][0] <= 0 <= differences[rule][1]]
    return {
        "passes": bool(passes),
        "beats_random": bool(beats_random),
        "beats_goals_assists": bool(beats["goals_assists"]),
        "beats_most_minutes": bool(beats["most_minutes"]),
        "random_p": float(random_p),
        "hits_needed": int(needed),
        "found": [int(i) for i in found],
        "missed": [int(i) for i in missed],
        "headline": headline,
        "ahead_not_proven": unproven,
    }


def _name_tokens(name: str | None) -> set[str]:
    if not isinstance(name, str):
        return set()
    plain = "".join(c for c in unicodedata.normalize("NFKD", name) if not unicodedata.combining(c))
    for apostrophe in ("'", "\u2019", "`"):
        plain = plain.replace(apostrophe, "")
    return set("".join(c if c.isalnum() else " " for c in plain.casefold()).split())


def match_name(players: pd.DataFrame, first: str, last: str) -> list[int]:
    """Ids whose name or nickname holds both the first and the last name, ignoring accents and case."""
    wanted = _name_tokens(first) | _name_tokens(last)
    return [
        int(r.player_id)
        for r in players.itertuples()
        if wanted <= _name_tokens(r.name) or wanted <= _name_tokens(r.nickname)
    ]
