"""Synthetic events in the pipeline's `events` shape, for tests and the parity fixture (no StatsBomb rows).

A match is two teams alternating possession in random runs. Shots are more likely and more often goals close to
goal, so a trained model has a real signal to find. Every event type the action mapping reads appears, as do
penalties, corners, own goals and a second period.
"""

from __future__ import annotations

import uuid

import numpy as np
import pandas as pd

from .actions import EVENT_COLUMNS

_PASS_TYPES = [None, None, None, None, "Throw-in", "Corner", "Free Kick", "Goal Kick", "Recovery", "Kick Off"]
_OTHER = [
    "Interception",
    "Clearance",
    "Block",
    "Ball Recovery",
    "Goal Keeper",
    "Foul Committed",
    "Miscontrol",
    "Dispossessed",
    "Dribble",
    "Duel",
    "Ball Receipt*",
]


def make_events(
    n_matches: int, per_match: int, seed: int = 3, first_match_id: int = 1000
) -> tuple[pd.DataFrame, set[str]]:
    """(events, penalty event ids). Match ids start at `first_match_id`; event ids are deterministic."""
    rng = np.random.default_rng(seed)
    rows: list[dict] = []
    penalties: set[str] = set()
    for m in range(n_matches):
        match_id = first_match_id + m
        teams = (10 * (m + 1), 10 * (m + 1) + 1)
        team = teams[0]
        clock = 0
        period = 1
        for i in range(per_match):
            if i == per_match // 2:
                period, clock = 2, 2700
            clock += int(rng.integers(1, 9))
            if rng.random() < 0.18:
                team = teams[1] if team == teams[0] else teams[0]
            x = float(np.clip(rng.normal(60, 28), 0.5, 119.5))
            y = float(np.clip(rng.normal(40, 18), 0.5, 79.5))
            r = rng.random()
            row = dict.fromkeys(EVENT_COLUMNS)
            row.update(
                event_id=str(uuid.UUID(int=int(rng.integers(0, 2**62)) << 32 | (match_id << 12) | i)),
                match_id=match_id,
                idx=i,
                period=period,
                minute=clock // 60,
                second=clock % 60,
                team_id=team,
                player_id=float(team * 100 + int(rng.integers(1, 12))),
                x=x,
                y=y,
            )
            if r < 0.46:
                complete = rng.random() < 0.8
                row.update(
                    type="Pass",
                    outcome="Complete"
                    if complete
                    else str(
                        rng.choice(
                            ["Incomplete", "Out", "Pass Offside", "Unknown", "Injury Clearance"],
                            p=[0.7, 0.2, 0.04, 0.04, 0.02],
                        )
                    ),
                    end_x=float(np.clip(x + rng.normal(8, 14), 0, 120)),
                    end_y=float(np.clip(y + rng.normal(0, 12), 0, 80)),
                    body_part=str(rng.choice(["Right Foot", "Left Foot", "Head", "Other"], p=[0.5, 0.3, 0.15, 0.05])),
                    pass_type=_PASS_TYPES[int(rng.integers(0, len(_PASS_TYPES)))],
                    pass_cross=True if rng.random() < 0.05 else None,
                )
            elif r < 0.68:
                row.update(
                    type="Carry",
                    end_x=float(np.clip(x + rng.normal(5, 6), 0, 120)),
                    end_y=float(np.clip(y + rng.normal(0, 5), 0, 80)),
                )
            elif r < 0.73:
                near = float(np.clip(120 - rng.gamma(2.5, 6.0), 70, 119.5))
                row.update(
                    x=near,
                    y=float(np.clip(rng.normal(40, 9), 1, 79)),
                    type="Shot",
                    body_part=str(rng.choice(["Right Foot", "Left Foot", "Head"], p=[0.5, 0.3, 0.2])),
                )
                p_goal = 0.04 + 0.5 * max(0.0, (near - 100) / 20)
                goal = rng.random() < p_goal
                row.update(
                    outcome="Goal" if goal else str(rng.choice(["Saved", "Blocked", "Off T", "Post", "Wayward"])),
                    end_x=120.0,
                    end_y=float(np.clip(rng.normal(40, 4), 30, 50)),
                )
                if rng.random() < 0.06:
                    penalties.add(str(row["event_id"]))
            elif r < 0.995:
                kind = _OTHER[int(rng.integers(0, len(_OTHER)))]
                row.update(type=kind)
                if kind == "Duel":
                    tackle = rng.random() < 0.6
                    row.update(
                        duel_type="Tackle" if tackle else "Aerial Lost",
                        outcome=str(rng.choice(["Won", "Lost In Play", "Success Out", "Lost Out"])) if tackle else None,
                    )
                elif kind == "Interception":
                    row.update(outcome=str(rng.choice(["Won", "Lost In Play", "Success In Play"])))
                elif kind == "Dribble":
                    row.update(outcome=str(rng.choice(["Complete", "Incomplete"])))
                elif kind == "Goal Keeper":
                    row.update(
                        gk_type=str(
                            rng.choice(["Shot Saved", "Collected", "Goal Conceded", "Shot Faced", "Penalty Conceded"])
                        )
                    )
                elif kind == "Foul Committed" and rng.random() < 0.15:
                    row.update(card="Yellow Card")
            else:
                row.update(type="Own Goal Against", x=float(np.clip(rng.normal(8, 3), 0.5, 20)), y=40.0)
            rows.append(row)
    events = pd.DataFrame(rows, columns=EVENT_COLUMNS)
    return events, penalties
