"""Per-player aggregates for shrinkage, from per-match counts.

The input is two frames (aggregate counts only; the licence forbids committing player rows, so
nothing here is ever written to disk except fitted priors):
  matches: player_id, match_id, match_date, minutes, position_group  (one row per match played)
  counts:  player_id, match_id, metric_id, total                     (sparse: absent means zero)
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

MATCH_COLS = ["player_id", "match_id", "match_date", "minutes", "position_group"]


def load_duckdb(path: str | Path, comp_season: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    """The two frames from a built `scoutlens.duckdb` (read-only)."""
    import duckdb

    con = duckdb.connect(str(path), read_only=True)
    try:
        matches = con.execute(
            """SELECT pm.player_id, pm.match_id, m.match_date, pm.minutes, ps.position_group
               FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
               JOIN (SELECT player_id, any_value(position_group) AS position_group
                     FROM player_season WHERE comp_season = ? GROUP BY player_id) ps ON ps.player_id = pm.player_id
               WHERE m.comp_season = ? AND pm.minutes > 0 AND ps.position_group IS NOT NULL""",
            [comp_season, comp_season],
        ).df()
        counts = con.execute(
            "SELECT player_id, match_id, metric_id, total FROM player_match_metric WHERE comp_season = ?",
            [comp_season],
        ).df()
    finally:
        con.close()
    return matches, counts


def load_ranked_groups(path: str | Path, comp_season: str) -> dict[str, set[str]]:
    """The position groups each metric is ranked for: those where the build gave at least one player a percentile.

    Empty when the database has no season tables to say so.
    """
    import duckdb

    con = duckdb.connect(str(path), read_only=True)
    try:
        if not con.execute(
            "SELECT 1 FROM information_schema.tables WHERE table_name = 'player_season_metric'"
        ).fetchone():
            return {}
        rows = con.execute(
            """SELECT DISTINCT psm.metric_id, ps.position_group
               FROM player_season_metric psm
               JOIN player_season ps ON ps.comp_season = psm.comp_season AND ps.player_id = psm.player_id
               WHERE psm.comp_season = ? AND psm.percentile IS NOT NULL AND ps.position_group IS NOT NULL""",
            [comp_season],
        ).fetchall()
    finally:
        con.close()
    out: dict[str, set[str]] = {}
    for metric_id, group in rows:
        out.setdefault(str(metric_id), set()).add(str(group))
    return out


def add_halves(matches: pd.DataFrame) -> pd.DataFrame:
    """`half` is the parity of the player's own match number, by date: the split the pipeline's reliability uses."""
    m = matches.sort_values(["player_id", "match_date", "match_id"]).copy()
    m["half"] = m.groupby("player_id").cumcount() % 2
    return m


def _dense(matches: pd.DataFrame, counts: pd.DataFrame, metric_id: str, col: str) -> pd.DataFrame:
    c = counts.loc[counts["metric_id"] == metric_id, ["player_id", "match_id", "total"]]
    d = matches.merge(c, on=["player_id", "match_id"], how="left")
    d[col] = d["total"].fillna(0.0)
    return d.drop(columns="total")


def player_counts(matches: pd.DataFrame, counts: pd.DataFrame, metric_id: str) -> pd.DataFrame:
    """One row per player: group, minutes, exposure e (in 90s), total y, sampling terms for phi and the normal family."""
    d = _dense(matches, counts, metric_id, "x")
    d["e"] = d["minutes"] / 90.0
    g = d.groupby("player_id")
    out = g.agg(
        group=("position_group", "first"),
        minutes=("minutes", "sum"),
        e=("e", "sum"),
        y=("x", "sum"),
        n_rows=("x", "size"),
    )
    r = (out["y"] / out["e"]).rename("r")
    d = d.join(r, on="player_id")
    resid = (d["x"] - d["r"] * d["e"]) ** 2
    d["resid"] = resid
    d["pearson"] = np.where(d["r"] > 0, resid / (d["r"] * d["e"]).where(d["r"] > 0, 1.0), 0.0)
    out["ss"] = d.groupby("player_id")["resid"].sum()
    out["pearson"] = d.groupby("player_id")["pearson"].sum()
    out["r"] = r
    out["n_pos"] = np.where(out["y"] > 0, out["n_rows"], 0)
    out["s2"] = out["n_rows"] / (out["n_rows"] - 1).clip(lower=1) * out["ss"] / out["e"] ** 2
    return out.reset_index()


def player_rates(matches: pd.DataFrame, counts: pd.DataFrame, num_id: str, den_id: str) -> pd.DataFrame:
    """One row per player: successes k, attempts n and the Pearson term for the design effect."""
    d = _dense(matches, counts, num_id, "k")
    d = d.merge(_dense(matches, counts, den_id, "n")[["player_id", "match_id", "n"]], on=["player_id", "match_id"])
    d["k"] = np.minimum(d["k"], d["n"])
    tot = d.groupby("player_id").agg(
        group=("position_group", "first"), minutes=("minutes", "sum"), k=("k", "sum"), n=("n", "sum")
    )
    p = (tot["k"] / tot["n"].where(tot["n"] > 0)).rename("p")
    d = d.join(p, on="player_id")
    ok = (d["n"] > 0) & (d["p"] > 0) & (d["p"] < 1)
    var = (d["n"] * d["p"] * (1 - d["p"])).where(ok, 1.0)
    d["pearson"] = np.where(ok, (d["k"] - d["n"] * d["p"]) ** 2 / var, 0.0)
    d["rows"] = ok.astype(int)
    tot["pearson"] = d.groupby("player_id")["pearson"].sum()
    tot["n_rows"] = d.groupby("player_id")["rows"].sum()
    return tot[tot["n"] > 0].reset_index()


def pearson_dispersion(pearson: np.ndarray, n_rows: np.ndarray, floor: float = 1.0) -> float:
    """Pearson chi-square over its degrees of freedom (rows minus one fitted rate per player); never under `floor`."""
    keep = n_rows > 0
    dof = float(n_rows[keep].sum() - keep.sum())
    if dof <= 0:
        return floor
    return max(float(pearson[keep].sum()) / dof, floor)
