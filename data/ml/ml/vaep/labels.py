"""Labels and values: P(score) and P(concede) within the next actions, and the value of an action.

Design position: the label of action i is 1 when, among actions i .. i+horizon-1 of the same match and period,
its team scores (or the opponent scores an own goal). The value of an action is how much it moves those two
probabilities, measured against the state before it (Decroos et al. 2019; socceraction's handling of possession
changes, long gaps, goals, penalties and corners). Probabilities are for the state AFTER the action.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .actions import SHOT_TYPES, SUCCESS, TYPE_ID
from .features import goal_for


def make_labels(actions: pd.DataFrame, horizon: int) -> tuple[np.ndarray, np.ndarray]:
    """(scores, concedes) as 0/1 int arrays, aligned with `actions` (ordered by match, idx)."""
    n = len(actions)
    team = actions["team_id"].to_numpy()
    match = actions["match_id"].to_numpy()
    period = actions["period"].to_numpy()
    scorer = goal_for(actions)
    scores = np.zeros(n, dtype=bool)
    concedes = np.zeros(n, dtype=bool)
    for k in range(horizon):
        if k >= n:
            break
        ahead = np.arange(n) + k
        valid = ahead < n
        j = np.where(valid, ahead, n - 1)
        ok = valid & (match[j] == match) & (period[j] == period)
        s = scorer[j]
        scores |= ok & (s == team)
        concedes |= ok & (s != -1) & (s != team)
    return scores.astype(int), concedes.astype(int)


def priors_from_labels(actions: pd.DataFrame, scores: np.ndarray) -> dict[str, float]:
    """Fixed 'before' probabilities for penalties and corners: the observed rate of scoring within the horizon."""
    type_id = actions["type_id"].to_numpy()
    out = {}
    for name, ids in (("penalty", [TYPE_ID["shot_penalty"]]), ("corner", [TYPE_ID["corner"]])):
        mask = np.isin(type_id, ids)
        out[name] = float(scores[mask].mean()) if mask.any() else 0.0
    return out


def action_values(
    actions: pd.DataFrame,
    p_score: np.ndarray,
    p_concede: np.ndarray,
    priors: dict[str, float],
    same_phase_seconds: float,
) -> pd.DataFrame:
    """offensive, defensive and vaep per action, given the probabilities of the state after each action."""
    n = len(actions)
    match = actions["match_id"].to_numpy()
    team = actions["team_id"].to_numpy()
    period = actions["period"].to_numpy()
    time_s = actions["time_s"].to_numpy()
    type_id = actions["type_id"].to_numpy()
    result = actions["result"].to_numpy()

    def prev(a: np.ndarray, fill: float) -> np.ndarray:
        out = np.empty(n, dtype=float)
        out[0:1] = fill
        out[1:] = a[:-1]
        return out

    p_s, p_c = np.asarray(p_score, dtype=float), np.asarray(p_concede, dtype=float)
    same_team = prev(team, -1) == team
    no_prev = (np.arange(n) == 0) | (prev(match, -1) != match)
    prev_s = np.where(same_team, prev(p_s, 0.0), prev(p_c, 0.0))
    prev_c = np.where(same_team, prev(p_c, 0.0), prev(p_s, 0.0))
    too_long = (np.abs(time_s - prev(time_s, 0.0)) > same_phase_seconds) | (prev(period, -1) != period)
    was_goal = np.isin(prev(type_id, -1), [TYPE_ID[t] for t in SHOT_TYPES]) & (prev(result, -1) == SUCCESS)
    reset = no_prev | too_long | was_goal
    prev_s = np.where(reset, 0.0, prev_s)
    prev_c = np.where(reset, 0.0, prev_c)
    prev_s = np.where(type_id == TYPE_ID["shot_penalty"], priors["penalty"], prev_s)
    prev_s = np.where(type_id == TYPE_ID["corner"], priors["corner"], prev_s)
    offensive = p_s - prev_s
    defensive = -(p_c - prev_c)
    return pd.DataFrame({"offensive": offensive, "defensive": defensive, "vaep": offensive + defensive})
