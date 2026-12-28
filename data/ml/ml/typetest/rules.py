"""The numbers and names of docs/type-test/PROTOCOL.md, in one place.

Design position: the protocol was approved before the test leagues were downloaded, so these are constants, not
settings. The two JSON blocks are copies of packages/shared (types, rate metrics, attempt bars, direction); a test in
the pipeline reads them and compares them with the originals. Everything the protocol takes from the first case study
is in ml.casestudy.rules and is imported from there.
"""

from __future__ import annotations

import json
from typing import Any

LEAGUES = {"11_27": "La Liga", "12_27": "Serie A", "7_27": "Ligue 1"}
# Only for the illustration, whose answer was already known.
ILLUSTRATION_COMP_SEASON = "2_27"

# In the order of packages/shared/src/archetypes.ts: it settles a tie between two types.
TYPES_JSON = """
[
 {"id": "ball-playing-centre-back", "position": "CB",
  "weights": [["progressive_passes", 3], ["pass_completion_under_pressure_pct", 2], ["pass_completion_pct", 2],
              ["interceptions", 1]],
  "floors": [["pass_completion_pct", 40]]},
 {"id": "aerial-stopper", "position": "CB",
  "weights": [["aerial_win_pct", 3], ["aerials_won", 2], ["blocks", 2], ["tackle_win_pct", 1], ["dribbled_past", 1]],
  "floors": []},
 {"id": "creative-full-back", "position": "FB",
  "weights": [["xa", 3], ["key_passes", 2], ["progressive_carries", 2], ["progressive_passes", 1],
              ["dribbles_completed", 1]],
  "floors": [["progressive_carries", 40]]},
 {"id": "defend-first-full-back", "position": "FB",
  "weights": [["tackles_won", 3], ["interceptions", 2], ["tackle_win_pct", 2], ["dribbled_past", 1], ["blocks", 1]],
  "floors": []},
 {"id": "press-resistant-midfielder", "position": "DM_CM",
  "weights": [["pass_completion_under_pressure_pct", 3], ["dispossessed", 2], ["miscontrols", 1],
              ["progressive_passes", 2]],
  "floors": [["pass_completion_under_pressure_pct", 40]]},
 {"id": "ball-winning-midfielder", "position": "DM_CM",
  "weights": [["tackles_won", 3], ["interceptions", 2], ["ball_recoveries", 2], ["tackle_win_pct", 1],
              ["fouls_committed", 1]],
  "floors": [["tackles_won", 40]]},
 {"id": "deep-playmaker", "position": "DM_CM",
  "weights": [["progressive_passes", 3], ["passes_into_final_third", 2], ["xt_added", 2], ["switches", 1],
              ["pass_completion_pct", 1]],
  "floors": []},
 {"id": "chance-creating-midfielder", "position": "DM_CM",
  "weights": [["xa", 3], ["key_passes", 2], ["passes_into_box", 2], ["progressive_carries", 1]],
  "floors": []},
 {"id": "ball-carrying-winger", "position": "AM_W",
  "weights": [["progressive_carries", 3], ["dribbles_completed", 3], ["dribble_success_pct", 2], ["box_touches", 1]],
  "floors": [["progressive_carries", 60]]},
 {"id": "chance-creating-attacker", "position": "AM_W",
  "weights": [["xa", 3], ["key_passes", 3], ["passes_into_box", 2], ["xt_added", 1]],
  "floors": []},
 {"id": "goal-scoring-attacker", "position": "AM_W",
  "weights": [["npxg", 3], ["np_goals", 2], ["box_touches", 2], ["np_shots", 1]],
  "floors": []},
 {"id": "poacher", "position": "ST",
  "weights": [["np_goals", 3], ["npxg", 3], ["box_touches", 2], ["np_shots", 1]],
  "floors": [["box_touches", 50]]},
 {"id": "pressing-forward", "position": "ST",
  "weights": [["pressures", 3], ["npxg", 2], ["np_goals", 1], ["fouls_won", 1], ["dispossessed", 1]],
  "floors": [["pressures", 60]]},
 {"id": "creative-striker", "position": "ST",
  "weights": [["xa", 3], ["key_passes", 2], ["npxg", 2], ["passes_into_box", 1]],
  "floors": []}
]
"""

# The metrics of the types that are not a plain "more is better" per 90: rates as [numerator, denominator, attempts
# needed], and those where fewer is better.
METRICS_JSON = """
{
 "rates": {
  "aerial_win_pct": ["aerials_won", "aerial_duels", 20],
  "dribble_success_pct": ["dribbles_completed", "dribbles_attempted", 20],
  "pass_completion_pct": ["passes_completed", "passes_attempted", 200],
  "pass_completion_under_pressure_pct": ["passes_completed_under_pressure", "passes_attempted_under_pressure", 40],
  "tackle_win_pct": ["tackles_won", "tackles", 20]
 },
 "lower_better": ["dispossessed", "dribbled_past", "fouls_committed", "miscontrols"]
}
"""

TYPES: list[dict[str, Any]] = json.loads(TYPES_JSON)
_METRICS = json.loads(METRICS_JSON)
RATES: dict[str, tuple[str, str, int]] = {k: (v[0], v[1], v[2]) for k, v in _METRICS["rates"].items()}
LOWER_BETTER = frozenset(_METRICS["lower_better"])

RULE_TYPES = "types"
RANKED_RULES = ("types", "equal_average", "goals_assists", "most_minutes")
RULES = (*RANKED_RULES, "random")
# Types are compared with these; the first two are also conditions of a pass, with beating random.
BASELINES = ("equal_average", "goals_assists", "most_minutes")
TO_BEAT = ("equal_average", "goals_assists")

PASS_CLAIM = "Picked better than the equal average in three unseen leagues"
FAIL_CLAIM = "Types are a way to search, not shown to be better"


def types_of(group: str) -> list[dict[str, Any]]:
    return [t for t in TYPES if t["position"] == group]


def metrics_of(group: str) -> list[str]:
    """Every metric the types of a position use, weighted or floored."""
    return sorted({m for t in types_of(group) for m, _ in [*t["weights"], *t["floors"]]})
