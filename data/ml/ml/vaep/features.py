"""Game-state features from the last three actions (Decroos et al. 2019), and the match-to-fold rule.

Design position: the state at action i is a_i, a_(i-1), a_(i-2), all put in the frame of a_i's team (a
previous action by the other team is mirrored), plus the score and the clock at a_i. A match with fewer than
three earlier actions repeats its first action. Everything is plain arithmetic on arrays so that the
TypeScript port can match it to the last digit (data/pipeline/src/apply-models/vaep.ts).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .actions import ACTION_TYPES, BODY_HEAD, BODY_OTHER, FAIL, OWN_GOAL, SHOT_TYPES, SUCCESS, TYPE_ID

PITCH_L = 120.0
PITCH_W = 80.0
GOAL_Y = 40.0
STATES = 3
FOLD_MULTIPLIER = 2654435761


def fold_of(match_id: np.ndarray | int, k: int) -> np.ndarray | int:
    """Deterministic fold of a match: ((id * 2654435761) mod 2^32 >> 16) mod k. The pipeline uses the same rule."""
    mixed = (np.asarray(match_id, dtype=np.uint64) * np.uint64(FOLD_MULTIPLIER)) & np.uint64(0xFFFFFFFF)
    out = (mixed >> np.uint64(16)) % np.uint64(k)
    return int(out) if np.ndim(match_id) == 0 else out.astype(int)


def _names() -> list[str]:
    names: list[str] = []
    for s in range(STATES):
        p = f"a{s}_"
        names += [f"{p}type={t}" for t in ACTION_TYPES]
        names += [f"{p}result={r}" for r in ("fail", "success", "owngoal")]
        names += [f"{p}body={b}" for b in ("foot", "head", "other")]
        names += [f"{p}start_x", f"{p}start_y", f"{p}end_x", f"{p}end_y", f"{p}dx", f"{p}dy", f"{p}movement"]
        names += [f"{p}start_dist_goal", f"{p}start_angle_goal", f"{p}end_dist_goal", f"{p}end_angle_goal"]
        if s > 0:
            names += [f"{p}same_team", f"{p}time_delta"]
    names += ["period", "time_in_period", "goals_team", "goals_opponent", "goal_diff"]
    return names


FEATURE_NAMES = _names()


def goal_for(actions: pd.DataFrame) -> np.ndarray:
    """The team credited with a goal at each action, or -1: a successful shot scores for its own team, an own goal for the other."""
    team = actions["team_id"].to_numpy()
    lo = actions.groupby("match_id")["team_id"].transform("min").to_numpy()
    hi = actions.groupby("match_id")["team_id"].transform("max").to_numpy()
    other = np.where(team == lo, hi, lo)
    is_shot_goal = np.isin(actions["type_id"].to_numpy(), [TYPE_ID[t] for t in SHOT_TYPES]) & (
        actions["result"].to_numpy() == SUCCESS
    )
    is_own = actions["result"].to_numpy() == OWN_GOAL
    return np.where(is_shot_goal, team, np.where(is_own, other, -1))


def build_features(actions: pd.DataFrame) -> np.ndarray:
    """(n, len(FEATURE_NAMES)) float64 features. `actions` must be ordered by (match_id, idx)."""
    n = len(actions)
    match = actions["match_id"].to_numpy()
    starts = np.zeros(n, dtype=int)
    if n:
        change = np.flatnonzero(match[1:] != match[:-1]) + 1
        first = np.zeros(n, dtype=int)
        first[change] = change
        starts = np.maximum.accumulate(first)
    base = np.arange(n)
    team = actions["team_id"].to_numpy()
    cols: list[np.ndarray] = []
    for s in range(STATES):
        j = np.maximum(base - s, starts)
        flip = team[j] != team
        x0 = actions["x"].to_numpy()[j]
        y0 = actions["y"].to_numpy()[j]
        x1 = actions["end_x"].to_numpy()[j]
        y1 = actions["end_y"].to_numpy()[j]
        sx = np.clip(np.where(flip, PITCH_L - x0, x0), 0.0, PITCH_L)
        sy = np.clip(np.where(flip, PITCH_W - y0, y0), 0.0, PITCH_W)
        ex = np.clip(np.where(flip, PITCH_L - x1, x1), 0.0, PITCH_L)
        ey = np.clip(np.where(flip, PITCH_W - y1, y1), 0.0, PITCH_W)
        type_id = actions["type_id"].to_numpy()[j]
        result = actions["result"].to_numpy()[j]
        body = actions["body"].to_numpy()[j]
        cols += [(type_id == t).astype(float) for t in range(len(ACTION_TYPES))]
        cols += [(result == r).astype(float) for r in (FAIL, SUCCESS, OWN_GOAL)]
        cols += [(body == b).astype(float) for b in (0, BODY_HEAD, BODY_OTHER)]
        dx, dy = ex - sx, ey - sy
        cols += [sx, sy, ex, ey, dx, dy, np.sqrt(dx * dx + dy * dy)]
        for px, py in ((sx, sy), (ex, ey)):
            gx, gy = PITCH_L - px, np.abs(py - GOAL_Y)
            cols += [np.sqrt(gx * gx + gy * gy), np.arctan2(gy, gx)]
        if s > 0:
            cols += [
                (team[j] == team).astype(float),
                np.maximum(actions["time_s"].to_numpy() - actions["time_s"].to_numpy()[j], 0.0),
            ]
    period = actions["period"].to_numpy()
    time_s = actions["time_s"].to_numpy()
    cols += [period.astype(float), time_s - np.where(period == 2, 2700, 0).astype(float)]
    scorer = goal_for(actions)
    lo = actions.groupby("match_id")["team_id"].transform("min").to_numpy()
    goals_lo = _before(match, scorer == lo)
    goals_hi = _before(match, (scorer != lo) & (scorer != -1))
    own = np.where(team == lo, goals_lo, goals_hi)
    opp = np.where(team == lo, goals_hi, goals_lo)
    cols += [own, opp, own - opp]
    return np.column_stack(cols).astype(float)


def _before(match: np.ndarray, flag: np.ndarray) -> np.ndarray:
    """Running count of `flag` within each match, not counting the current row."""
    f = flag.astype(float)
    frame = pd.DataFrame({"m": match, "f": f})
    return (frame.groupby("m")["f"].cumsum() - f).to_numpy()
