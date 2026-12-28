"""Moves and shots for the xT fit, read from OUR Parquet (one source of truth; no statsbombpy).

Design position: a move is a Pass or a Carry. A pass succeeds only when its outcome is
`Complete`; a carry has no failure outcome in StatsBomb data, so it always succeeds. Moves
missing a start or end coordinate are dropped (they cannot be placed in a cell). Penalties
are left out of the shots: a penalty is awarded by a foul, not reached by moving the ball
into the spot cell, and keeping them would inflate that cell's scoring rate.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

MOVE_TYPES = ["Pass", "Carry"]
COMPLETE = "Complete"


def load_moves(events_dir: str | Path) -> pd.DataFrame:
    df = pd.read_parquet(
        events_dir,
        columns=["type", "outcome", "x", "y", "end_x", "end_y"],
        filters=[("type", "in", MOVE_TYPES)],
    )
    return moves_from_events(df)


def moves_from_events(events: pd.DataFrame) -> pd.DataFrame:
    moves = events[events["type"].isin(MOVE_TYPES)].dropna(subset=["x", "y", "end_x", "end_y"]).copy()
    moves["success"] = (moves["type"] == "Carry") | (moves["outcome"] == COMPLETE)
    return moves[["x", "y", "end_x", "end_y", "success"]].reset_index(drop=True)


def load_shots(shots_path: str | Path) -> pd.DataFrame:
    df = pd.read_parquet(shots_path, columns=["x", "y", "is_goal", "is_penalty"])
    return df[~df["is_penalty"]][["x", "y", "is_goal"]].reset_index(drop=True)
