"""The numbers and names of the protocol, in one place.

Design position: docs/case-study/PROTOCOL.md was approved before any result existed, so these are constants, not
settings. There is no config file and no command-line override. KEY_METRICS is a plain dict literal so that a test in
the pipeline can read it and compare it with the metric catalog.
"""

from __future__ import annotations

FREEZE_DATE = "2016-01-01"
COMP_SEASON = "2_27"

GROUPS = ("GK", "CB", "FB", "DM_CM", "AM_W", "ST")
# Goalkeepers are listed but never counted.
OUTFIELD = ("CB", "FB", "DM_CM", "AM_W", "ST")

KEY_METRICS: dict[str, list[str]] = {
    "GK": ["progressive_passes", "pass_completion_pct", "gk_goals_prevented"],
    "CB": ["progressive_passes", "pass_completion_pct", "tackle_win_pct", "interceptions"],
    "FB": ["xa", "progressive_passes", "progressive_carries", "tackles_won", "interceptions"],
    "DM_CM": ["progressive_passes", "pass_completion_pct", "xt_added", "tackles_won", "interceptions"],
    "AM_W": ["npxg", "xa", "key_passes", "dribbles_completed", "progressive_carries"],
    "ST": ["np_goals", "np_shots", "npxg", "xa", "box_touches"],
}

# Rate metrics among the key metrics: (numerator, denominator). Their value is the percentage, not a per-90.
RATES = {
    "pass_completion_pct": ("passes_completed", "passes_attempted"),
    "tackle_win_pct": ("tackles_won", "tackles"),
}

MIN_MINUTES_BEFORE = 450
MIN_MINUTES_AFTER = 450
SENSITIVITY_MIN_BEFORE = 900
MIN_POOL_SIZE = 20
PICKS_PER_GROUP = 5
SENSITIVITY_TOP_N = 3
HIT_PERCENTILE = 67
SENSITIVITY_HIT_LINES = (75, 50)
ALPHA = 0.05
N_BOOT = 10_000
SEED = 20160101

RULE_SCOUTLENS = "scoutlens"
RULES = ("scoutlens", "goals_assists", "most_minutes", "random", "first_half_vaep")
# Rules that rank players; random is worked out exactly instead.
RANKED_RULES = ("scoutlens", "goals_assists", "most_minutes", "first_half_vaep")
# The two baselines ScoutLens has to beat.
BASELINES = ("goals_assists", "most_minutes")
# Added after the results were known (protocol, "Changes"): ScoutLens and goals plus assists taking turns.
# Not a baseline, and no part of the verdict.
RULE_COMBINED = "combined"

VIEWS = ("vaep", "vaep_no_shots")
# Added later too: VAEP with the danger a player stopped. An event counts when the player won the ball or blocked
# the attack; None means every event of that type. The won outcomes are those of the pipeline's tackles_won.
ADDED_VIEW = "vaep_danger_stopped"
WON_OUTCOMES = ("Won", "Success In Play", "Success Out")
STOPS: dict[str, tuple[str, ...] | None] = {
    "Duel": WON_OUTCOMES,
    "Interception": WON_OUTCOMES,
    "Block": None,
    "Clearance": None,
    "Ball Recovery": None,
}
# Being beaten takes the same amount away.
BEATEN = "Dribbled Past"
CHECKS = ("main", "eligible_900", "top_3", "hit_line_75", "hit_line_50", "without_barely_played")

# The three players: key -> (first name, last name).
THREE: dict[str, tuple[str, str]] = {
    "kante": ("N'Golo", "Kanté"),
    "mahrez": ("Riyad", "Mahrez"),
    "vardy": ("Jamie", "Vardy"),
}

# Protocol section 3, per group: players with 450+ minutes before the freeze, with 900+, and how many of the 450 pool
# have 450+ minutes after. The scorer stops if the data disagrees.
EXPECTED_POOLS: dict[str, tuple[int, int, int]] = {
    "GK": (24, 20, 18),
    "CB": (59, 45, 53),
    "FB": (56, 41, 42),
    "DM_CM": (64, 47, 53),
    "AM_W": (75, 48, 62),
    "ST": (39, 24, 34),
}
