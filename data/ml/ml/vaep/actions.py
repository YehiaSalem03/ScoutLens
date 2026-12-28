"""Events to SPADL-like actions (Decroos et al. 2019), written for the pipeline's `events` table.

Design position: an action is one on-the-ball event that changes the game state, reduced to a
type, a result (fail, success or own goal), a body part and start and end coordinates in the
acting team's frame. Passes are split by how the ball was put in play (corner, throw-in, goal
kick, free kick, cross), because a corner and a throw-in do not carry the same threat. Events
that are not actions (receipts, pressures, substitutions, ...) are dropped. The TypeScript port in
`data/pipeline/src/apply-models/vaep.ts` follows these rules line for line; a parity fixture proves it.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

ACTION_TYPES = [
    "pass",
    "cross",
    "corner",
    "free_kick",
    "throw_in",
    "goal_kick",
    "carry",
    "take_on",
    "shot",
    "shot_penalty",
    "tackle",
    "interception",
    "clearance",
    "block",
    "recovery",
    "keeper",
    "foul",
    "bad_touch",
    "aerial_lost",
]
TYPE_ID = {name: i for i, name in enumerate(ACTION_TYPES)}

# Profile groups: how the product splits a player's VAEP.
ACTION_GROUPS = {
    "pass": ["pass", "cross", "corner", "free_kick", "throw_in", "goal_kick"],
    "carry": ["carry"],
    "dribble": ["take_on"],
    "shot": ["shot", "shot_penalty"],
    "defend": ["tackle", "interception", "clearance", "block", "recovery", "aerial_lost"],
    "other": ["keeper", "foul", "bad_touch"],
}

FAIL, SUCCESS, OWN_GOAL = 0, 1, 2
BODY_FOOT, BODY_HEAD, BODY_OTHER = 0, 1, 2
WON = ("Won", "Success In Play", "Success Out")
GK_CONCEDED = ("Goal Conceded", "Penalty Conceded")
PASS_TYPE_ACTION = {"Corner": "corner", "Throw-in": "throw_in", "Goal Kick": "goal_kick", "Free Kick": "free_kick"}
# Actions whose end point is where the ball ended up; every other action ends where it started.
MOVE_TYPES = {"pass", "cross", "corner", "free_kick", "throw_in", "goal_kick", "carry", "shot", "shot_penalty"}
SHOT_TYPES = ("shot", "shot_penalty")

EVENT_COLUMNS = [
    "event_id",
    "match_id",
    "idx",
    "period",
    "minute",
    "second",
    "team_id",
    "player_id",
    "type",
    "outcome",
    "x",
    "y",
    "end_x",
    "end_y",
    "body_part",
    "pass_type",
    "pass_cross",
    "duel_type",
    "gk_type",
    "card",
]


def _action_type(row_type: str, outcome, pass_type, pass_cross, duel_type, is_penalty: bool) -> str | None:
    if row_type == "Pass":
        if outcome == "Injury Clearance":
            return None
        if pass_type in PASS_TYPE_ACTION:
            return PASS_TYPE_ACTION[pass_type]
        return "cross" if pass_cross is True or pass_cross == 1 else "pass"
    if row_type == "Carry":
        return "carry"
    if row_type == "Dribble":
        return "take_on"
    if row_type == "Shot":
        return "shot_penalty" if is_penalty else "shot"
    if row_type == "Duel":
        if duel_type == "Tackle":
            return "tackle"
        if duel_type == "Aerial Lost":
            return "aerial_lost"
        return None
    simple = {
        "Interception": "interception",
        "Clearance": "clearance",
        "Block": "block",
        "Ball Recovery": "recovery",
        "Goal Keeper": "keeper",
        "Foul Committed": "foul",
        "Miscontrol": "bad_touch",
        "Dispossessed": "bad_touch",
        "Own Goal Against": "bad_touch",
    }
    return simple.get(row_type)


def _result(name: str, row_type: str, outcome, gk_type, card) -> int:
    if row_type == "Own Goal Against":
        return OWN_GOAL
    if name in ("shot", "shot_penalty"):
        return SUCCESS if outcome == "Goal" else FAIL
    if name in ("tackle", "interception"):
        return SUCCESS if outcome in WON else FAIL
    if name in ("pass", "cross", "corner", "free_kick", "throw_in", "goal_kick", "take_on"):
        return SUCCESS if outcome == "Complete" else FAIL
    if name == "aerial_lost" or row_type in ("Miscontrol", "Dispossessed"):
        return FAIL
    if name == "keeper":
        return FAIL if gk_type in GK_CONCEDED else SUCCESS
    if name == "foul":
        return FAIL if isinstance(card, str) else SUCCESS
    return SUCCESS


def _body(body_part) -> int:
    if body_part == "Head":
        return BODY_HEAD
    if body_part in ("Right Foot", "Left Foot"):
        return BODY_FOOT
    return BODY_OTHER


def events_to_actions(events: pd.DataFrame, penalty_ids: set[str] | None = None) -> pd.DataFrame:
    """One row per action, ordered by (match_id, idx). `penalty_ids` are the event ids of penalty shots."""
    penalty_ids = penalty_ids or set()
    keep = (
        events["type"].isin(
            [
                "Pass",
                "Carry",
                "Dribble",
                "Shot",
                "Duel",
                "Interception",
                "Clearance",
                "Block",
                "Ball Recovery",
                "Goal Keeper",
                "Foul Committed",
                "Miscontrol",
                "Dispossessed",
                "Own Goal Against",
            ]
        )
        & events["x"].notna()
        & events["y"].notna()
        & events["team_id"].notna()
    )
    ev = events[keep].sort_values(["match_id", "idx"], kind="stable")
    rows = []
    for r in ev.itertuples(index=False):
        eid = str(r.event_id)
        name = _action_type(r.type, r.outcome, r.pass_type, r.pass_cross, r.duel_type, eid in penalty_ids)
        if name is None:
            continue
        move = name in MOVE_TYPES
        ex = r.end_x if move and not pd.isna(r.end_x) else r.x
        ey = r.end_y if move and not pd.isna(r.end_y) else r.y
        rows.append(
            (
                eid,
                int(r.match_id),
                int(r.idx),
                int(r.period),
                int(r.minute) * 60 + int(r.second),
                int(r.team_id),
                -1 if pd.isna(r.player_id) else int(r.player_id),
                TYPE_ID[name],
                _result(name, r.type, r.outcome, r.gk_type, r.card),
                _body(r.body_part),
                float(r.x),
                float(r.y),
                float(ex),
                float(ey),
            )
        )
    cols = [
        "event_id",
        "match_id",
        "idx",
        "period",
        "time_s",
        "team_id",
        "player_id",
        "type_id",
        "result",
        "body",
        "x",
        "y",
        "end_x",
        "end_y",
    ]
    return pd.DataFrame(rows, columns=cols)


def load_actions(events_dir: str | Path, shots_path: str | Path) -> pd.DataFrame:
    events = pd.read_parquet(events_dir, columns=EVENT_COLUMNS)
    shots = pd.read_parquet(shots_path, columns=["event_id", "is_penalty"])
    penalties = {str(e) for e in shots.loc[shots["is_penalty"], "event_id"]}
    return events_to_actions(events, penalties)


def group_of_type_id(type_id: np.ndarray) -> np.ndarray:
    """The profile group of each action type id, as strings."""
    lookup = np.array([next(g for g, names in ACTION_GROUPS.items() if n in names) for n in ACTION_TYPES])
    return lookup[type_id]
