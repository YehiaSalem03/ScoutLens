"""Synthetic shots in the pipeline's `shots` shape, drawn from a KNOWN logistic process.

Why synthetic: the licence forbids committing real StatsBomb rows, and a known generating
process lets tests assert that training recovers the signal (closer shots score higher)
instead of just checking that code runs. Used by pytest and for the 500-shot parity fixture.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .features import GOAL_CENTRE_Y, goal_angle, goal_distance

_BODY = ["Right Foot", "Left Foot", "Head", "Other"]
_BODY_P = [0.54, 0.29, 0.16, 0.01]
_TYPE = ["Open Play", "Free Kick", "Corner"]
_TYPE_P = [0.93, 0.065, 0.005]
_ASSIST = [
    None,
    "Regular Play",
    "Cross",
    "Corner",
    "Through Ball",
    "Free Kick",
    "Recovery",
    "Throw-in",
    "Cut-back",
    "Switch",
]
_ASSIST_P = [0.28, 0.42, 0.12, 0.07, 0.03, 0.03, 0.035, 0.007, 0.005, 0.003]


def make_shots(n: int, seed: int = 7, matches: int = 40) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    x = np.clip(120 - rng.gamma(3.0, 5.0, n), 60, 119.9)
    y = np.clip(rng.normal(40, 11, n), 0.1, 79.9)
    body = rng.choice(_BODY, n, p=_BODY_P)
    shot_type = rng.choice(_TYPE, n, p=_TYPE_P)
    assist = rng.choice(np.array(_ASSIST, dtype=object), n, p=_ASSIST_P)
    first_time = rng.random(n) < 0.3
    under_pressure = rng.random(n) < 0.2
    defenders = rng.poisson(1.2, n).astype(float)
    gk_dist = np.array([goal_distance(a, b) for a, b in zip(x, y)]) + rng.normal(0, 1.5, n)
    gk_off = np.abs(rng.normal(2.0, 1.5, n))
    one_on_one = rng.random(n) < 0.05
    follows_dribble = rng.random(n) < 0.01
    deflected = rng.random(n) < 0.015
    no_frame = rng.random(n) < 0.01
    defenders[no_frame] = np.nan
    gk_dist[no_frame] = np.nan
    gk_off[no_frame] = np.nan

    dist = np.array([goal_distance(a, b) for a, b in zip(x, y)])
    ang = np.array([goal_angle(a, b) for a, b in zip(x, y)])
    logit = (
        -1.0
        - 0.11 * dist
        + 1.3 * ang
        - 0.25 * np.nan_to_num(defenders, nan=1.0)
        - 0.9 * (body == "Head")
        - 0.6 * (shot_type == "Free Kick")
        + 0.5 * (assist == "Through Ball")
        - 0.3 * under_pressure
        + 0.9 * one_on_one
        + 0.4 * follows_dribble
        - 0.5 * deflected
    )
    goal = rng.random(n) < 1 / (1 + np.exp(-logit))
    # Placement (for xGOT): goals are placed nearer the posts and off the keeper's reach, saves
    # nearer the middle. On-target means a goal or a shot the keeper stopped.
    on_target = goal | (rng.random(n) < 0.3)
    dy = np.where(goal, 4.0 * rng.beta(2.2, 1.2, n), 4.0 * rng.beta(1.2, 2.2, n))
    end_y = GOAL_CENTRE_Y + np.where(rng.random(n) < 0.5, -dy, dy)
    end_z = np.where(goal, 2.67 * rng.beta(1.6, 1.8, n), 2.67 * rng.beta(1.2, 3.0, n))
    outcome = np.where(goal, "Goal", np.where(on_target, "Saved", np.where(rng.random(n) < 0.5, "Off T", "Blocked")))
    end_y = np.where(np.isin(outcome, ["Goal", "Saved"]), end_y, np.nan)
    end_z = np.where(np.isin(outcome, ["Goal", "Saved"]), end_z, np.nan)
    return pd.DataFrame(
        {
            "match_id": rng.integers(1, matches + 1, n).astype("int32"),
            "x": x,
            "y": y,
            "body_part": body,
            "shot_type": shot_type,
            "assist_type": assist,
            "first_time": first_time,
            "under_pressure": under_pressure,
            "defenders_in_cone": defenders,
            "gk_distance": gk_dist,
            "gk_off_line": gk_off,
            "one_on_one": one_on_one,
            "follows_dribble": follows_dribble,
            "deflected": deflected,
            "is_penalty": False,
            "outcome": outcome,
            "end_y": end_y,
            "end_z": end_z,
            "gk_id": rng.integers(1, 25, n).astype("int32"),
            "is_goal": goal,
            "xg_statsbomb": 1 / (1 + np.exp(-(logit + rng.normal(0, 0.15, n)))),
        }
    )
