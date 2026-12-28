"""The results as text.

Design position: `render` shows the whole result. `render_check` is for proving the run works without seeing it, so it
prints sizes and counts only: no name, id, rank, hit, rate or verdict.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from ml.casestudy.report import _table
from ml.typetest import rules

VIEW_LABELS = {"vaep": "VAEP (decides the verdict)", "vaep_no_shots": "VAEP without shots"}


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{100 * value:.1f}%"


def _league(comp_season: str) -> str:
    return rules.LEAGUES.get(comp_season, comp_season)


def render_check(results: Mapping[str, Any], sizes: Mapping[str, Any]) -> str:
    """Counts and sizes only."""
    picks = {name: sum(p["rule"] == name for p in results["picks"]) for name in rules.RANKED_RULES}
    out = ["Check run: every step ran. Sizes and counts only; nothing was written.", ""]
    out += _table(
        ("league", "group", "450+ before", "450+ after"),
        [(_league(p["comp_season"]), p["position_group"], p["eligible"], p["peers"]) for p in results["pools"]],
    )
    out += [
        "",
        f"eligible players: {sizes['eligible']}",
        f"percentiles matching the frozen build: {sizes['reconciled']} league, group and metric pairs",
        "pick rows: " + ", ".join(f"{name} {n}" for name, n in picks.items()),
        f"rate rows: {len(results['rates'])}",
    ]
    return "\n".join(out)


def _rates(rows: Sequence[Mapping[str, Any]]) -> list[str]:
    out = []
    for view, label in VIEW_LABELS.items():
        mine = [r for r in rows if r["view"] == view]
        out += ["", label]
        out += _table(
            ("rule", "picks", "hits", "rate", "95%", "random as good", "without barely played"),
            [
                (
                    r["rule"],
                    r["picks"],
                    f"{r['hits']:.1f}" if r["rule"] == "random" else r["hits"],
                    _pct(r["rate"]),
                    f"{_pct(r['lo'])} to {_pct(r['hi'])}",
                    "-" if r["random_p"] is None else f"{r['random_p']:.3f}",
                    f"{r['hits_played']}/{r['picks_played']}" if "picks_played" in r else "-",
                )
                for r in mine
            ],
        )
        ours = next(r for r in mine if r["rule"] == rules.RULE_TYPES)
        out += [
            f"types minus {name}: {_pct(ours[f'minus_{name}'])} "
            f"({_pct(ours[f'minus_{name}_lo'])} to {_pct(ours[f'minus_{name}_hi'])})"
            for name in rules.BASELINES
        ]
    return out


def render(results: Mapping[str, Any]) -> str:
    verdict = results["verdict"]
    lasting = results["lasting"]
    out = [
        f"Type test {results['type_test_id']}",
        "",
        f"Verdict: {'Pass' if verdict['passes'] else 'Fail'}. {verdict['claim']}.",
        f"Ahead, not proven against: {', '.join(verdict['ahead_not_proven']) or '-'}",
        f"Hits needed to beat random: {verdict['hits_needed']}",
        f"Suggested targets show first: {verdict['target_rule']}",
    ]
    out += _rates(results["rates"])
    out += ["", "By league"]
    out += _table(
        ("league", "rule", "picks", "hits", "hits without shots"),
        [
            (_league(r["comp_season"]), r["rule"], r["picks"], r["hits"], r["hits_no_shots"])
            for r in results["by_league"]
        ],
    )
    out += ["", "By type"]
    out += _table(
        ("type", "picks", "hits", "hits without shots", "barely played", "job lasted"),
        [
            (r["type_id"], r["picks"], r["hit"], r["hit_no_shots"], r["barely_played"], r["lasted"])
            for r in results["by_type"]
        ],
    )
    out += [
        "",
        f"Did the job last: {lasting['picks_lasted']} of {lasting['picks']} picks; "
        f"{lasting['eligible_lasted']} of {lasting['eligible']} eligible players with a type.",
        "",
        "Picks by type",
    ]
    out += _table(
        ("league", "group", "player", "type", "VAEP percentile after", "hit", "barely played"),
        [
            (
                _league(p["comp_season"]),
                p["position_group"],
                p["player_name"],
                p["type_id"],
                "-" if p["percentile"] is None else f"{p['percentile']:.0f}",
                "yes" if p["hit"] else "no",
                "yes" if p["barely_played"] else "no",
            )
            for p in results["picks"]
            if p["rule"] == rules.RULE_TYPES
        ],
    )
    return "\n".join(out)


def render_illustration(rows: Sequence[Mapping[str, Any]]) -> str:
    out = ["Premier League 2015/16 illustration: the answer was already known. It proves nothing.", ""]
    out += _table(
        ("player", "group", "in top 5", "rank", "type", "place in type", "VAEP percentile after", "hit"),
        [
            (
                r["key"],
                r.get("position_group", "-"),
                "yes" if r["in_top_5"] else "no",
                r.get("rank", "-"),
                r.get("type_id", "-"),
                r.get("place", "-"),
                "-" if r.get("percentile_after") is None else f"{r['percentile_after']:.0f}",
                "-" if "hit" not in r else ("yes" if r["hit"] else "no"),
            )
            for r in rows
        ],
    )
    return "\n".join(out)
