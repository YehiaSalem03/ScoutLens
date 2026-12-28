"""The shortlist rule: a copy of packages/shared/src/type-shortlist.ts.

Design position: the one difference is that a type score is rounded to 6 decimals before ordering (PROTOCOL.md
section 6). Both copies are tested against the same invented players.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

SCORE_PLACES = 6


def _present(value: float | None) -> bool:
    return value is not None and not math.isnan(value)


def weighted_average(percentiles: Mapping[str, float | None], weights: Sequence[Sequence[Any]]) -> float | None:
    """The weighted average of the measures the player has, to 6 decimals. None with none of them."""
    total = 0.0
    used = 0
    for metric, weight in weights:
        value = percentiles.get(metric)
        if value is not None and _present(value):
            total += value * weight
            used += weight
    return round(total / used, SCORE_PLACES) if used else None


def type_score(percentiles: Mapping[str, float | None], player_type: Mapping[str, Any]) -> float | None:
    """None when the type cannot list the player: a floor is missed or missing, or no weighted measure is there."""
    for metric, floor in player_type["floors"]:
        value = percentiles.get(metric)
        if value is None or not _present(value) or value < floor:
            return None
    return weighted_average(percentiles, player_type["weights"])


def shortlist(
    players: Sequence[Mapping[str, Any]], types: Sequence[Mapping[str, Any]], limit: int
) -> list[dict[str, Any]]:
    """Up to `limit` players, one row each: player_id, type_id, place (rank in that type) and score.

    A player has `player_id`, `minutes` and `percentiles`. A player with the same place and score in two types is
    shown under the one listed first.
    """
    best: dict[int, dict[str, Any]] = {}
    for player_type in types:
        scored = [
            (score, player)
            for player in players
            if (score := type_score(player["percentiles"], player_type)) is not None
        ]
        scored.sort(key=lambda s: (-s[0], -s[1]["minutes"], s[1]["player_id"]))
        for place, (score, player) in enumerate(scored, start=1):
            held = best.get(player["player_id"])
            if held is None or place < held["place"] or (place == held["place"] and score > held["score"]):
                best[player["player_id"]] = {
                    "player_id": player["player_id"],
                    "type_id": player_type["id"],
                    "place": place,
                    "score": score,
                    "minutes": player["minutes"],
                }
    ordered = sorted(best.values(), key=lambda p: (p["place"], -p["score"], -p["minutes"], p["player_id"]))
    return [{k: p[k] for k in ("player_id", "type_id", "place", "score")} for p in ordered[: max(0, limit)]]
