"""The results as text: everything sections 9 and 10 of the protocol say is published.

Design position: `render` shows the whole result. `render_check` is for proving the run works without seeing it, so it
prints sizes and counts only: no name, id, rank, hit, rate or verdict.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from ml.casestudy import rules

DETAILS = (
    "900-minute check: pools, percentiles, picks, baselines and peers are rebuilt from players with 900+ minutes "
    "before the freeze; peers still need 450 after; position groups and models are unchanged.",
    "Barely-played removed: those picks are dropped, not replaced; random draws the same number per position as "
    "ScoutLens has left, from players who reached 450 minutes after.",
    "Top 3: every rule and the random draw use 3 per position.",
    "Whole-ranking check: percentiles are worked out once, then clubs are resampled.",
    "Random gets its exact 95% range, not a bootstrap interval.",
    "One of the three with under 450 minutes after the freeze counts as no hit.",
)

CHECK_LABELS = {
    "main": "Main result (decides the verdict with the vaep view)",
    "eligible_900": "Sensitivity check: eligibility at 900 minutes",
    "top_3": "Sensitivity check: top 3 picks",
    "hit_line_75": "Sensitivity check: hit line at 75",
    "hit_line_50": "Sensitivity check: hit line at 50",
    "without_barely_played": "Sensitivity check: barely-played picks removed",
}
VIEW_LABELS = {
    "vaep": "VAEP",
    "vaep_no_shots": "VAEP without shots (second view)",
    "vaep_danger_stopped": "VAEP with danger stopped (added later)",
}
PICK_NOTES = {
    "first_half_vaep": " (reference line, not a hurdle)",
    "combined": " (added later, not a baseline; it has no score of its own)",
}
HEADLINES = {
    "yes": "Yes.",
    "partly": "Partly.",
    "not_these_three": "No, not these three.",
    "no": "No.",
}


def _num(value: Any, places: int = 3) -> str:
    return "-" if value is None else f"{value:.{places}f}"


def _pct(value: float | None) -> str:
    return "-" if value is None else f"{100 * value:.1f}%"


def _yes(value: bool | None) -> str:
    return "-" if value is None else ("yes" if value else "no")


def _table(head: Sequence[str], rows: Sequence[Sequence[Any]]) -> list[str]:
    cells = [[str(c) for c in r] for r in [head, *rows]]
    widths = [max(len(r[i]) for r in cells) for i in range(len(head))]
    return ["  ".join(c.ljust(w) for c, w in zip(r, widths)).rstrip() for r in cells]


def _rates(results: Mapping[str, Any]) -> list[str]:
    out: list[str] = []
    for check in rules.CHECKS:
        for view in (*rules.VIEWS, rules.ADDED_VIEW):
            rows = [r for r in results["rates"] if r["check"] == check and r["view"] == view]
            if not rows:
                continue
            out += ["", f"{CHECK_LABELS[check]} - {VIEW_LABELS[view]}"]
            out += _table(
                ("rule", "picks", "hits", "rate", "95% interval", "random does as well"),
                [
                    (
                        r["rule"],
                        r["picks"],
                        _num(r["hits"], 1) if r["rule"] == "random" else r["hits"],
                        _pct(r["rate"]),
                        f"{_pct(r['lo'])} to {_pct(r['hi'])}",
                        _pct(r["random_p"]),
                    )
                    for r in rows
                ],
            )
            ours = next(r for r in rows if r["rule"] == rules.RULE_SCOUTLENS)
            for baseline in rules.BASELINES:
                out.append(
                    f"  scoutlens minus {baseline}: {_pct(ours[f'minus_{baseline}'])} "
                    f"(95% {_pct(ours[f'minus_{baseline}_lo'])} to {_pct(ours[f'minus_{baseline}_hi'])})"
                )
            if check == "without_barely_played":
                out.append('  For a baseline, "random does as well" draws the number of picks that baseline has left.')
    return out


def _ranked(results: Mapping[str, Any]) -> list[str]:
    """The rules that named players in these results."""
    named = {p["rule"] for p in results["picks"]}
    return [*rules.RANKED_RULES, *([rules.RULE_COMBINED] if rules.RULE_COMBINED in named else [])]


def _picks(results: Mapping[str, Any]) -> list[str]:
    out: list[str] = []
    for rule in _ranked(results):
        counted = [p for p in results["picks"] if p["rule"] == rule and p["counted"]]
        out += ["", f"Picks by {rule}{PICK_NOTES.get(rule, '')}"]
        danger = bool(counted) and "vaep_danger90" in counted[0]
        out += _table(
            (
                "group",
                "#",
                "player",
                "id",
                "team",
                "score",
                "min before",
                "min after",
                "VAEP90",
                "pctl",
                "hit",
                "no-shots90",
                "pctl",
                "hit",
                *(("danger90", "pctl", "hit") if danger else ()),
                "note",
            ),
            [
                (
                    p["position_group"],
                    p["rank"],
                    p["player_name"],
                    p["player_id"],
                    p["team_id"],
                    _num(p["score"]),
                    _num(p["minutes_before"], 0),
                    _num(p["minutes_after"], 0),
                    _num(p["vaep90"]),
                    _num(p["percentile"], 1),
                    _yes(p["hit"]),
                    _num(p["vaep_no_shots90"]),
                    _num(p["percentile_no_shots"], 1),
                    _yes(p["hit_no_shots"]),
                    *(
                        (_num(p["vaep_danger90"]), _num(p["percentile_danger"], 1), _yes(p["hit_danger"]))
                        if danger
                        else ()
                    ),
                    "barely played" if p["barely_played"] else "",
                )
                for p in counted
            ],
        )
    keepers = [p for p in results["picks"] if not p["counted"]]
    out += ["", "Goalkeepers (never counted). Goals prevented is the pick rule's own metric."]
    out += _table(
        ("#", "player", "id", "score", "min before", "min after", "goals prevented per 90 after"),
        [
            (
                p["rank"],
                p["player_name"],
                p["player_id"],
                _num(p["score"]),
                _num(p["minutes_before"], 0),
                _num(p["minutes_after"], 0),
                _num(p["gk_goals_prevented90"]),
            )
            for p in keepers
        ],
    )
    return out


def _player(p: Mapping[str, Any], results_top: int) -> list[str]:
    after = p["after"]
    out = [
        "",
        f"{p['player_name']} (id {p['player_id']}, {p['position_group']}, team {p['team_id']})",
        f"  before: {_num(p['minutes_before'], 0)} minutes, rank {p['rank'] or '-'} of {p['pool_size']}, "
        f"score {_num(p['score'])}, found {_yes(p['found'])}, in top 3 {_yes(p['in_top_3'])}",
    ]
    out += [
        f"    {m['metric_id']}: {_num(m['value'])} (percentile {_num(m['percentile'], 1)})" for m in p["key_metrics"]
    ]
    out.append(f"  in the top {results_top} of: {', '.join(p['also_picked_by']) or 'no baseline or reference line'}")
    if p["found"] and "goals_assists" in p["also_picked_by"]:
        out.append("  goals plus assists finds this player too: ScoutLens added nothing here.")
    out.append(f"  most similar at the freeze ({p['similar_method'] or 'no profile'}; description, not a test):")
    for n in p["similar"]:
        shared = ", ".join(
            f"{s['metric_id']} ({_num(s['z_target'], 2)}/{_num(s['z_other'], 2)})" for s in n["shared_strengths"]
        )
        d = n["biggest_difference"]
        gap = (
            f"{d['metric_id']} ({_num(d['z_target'], 2)}/{_num(d['z_other'], 2)}, {d['higher']} higher)"
            if d
            else "none"
        )
        out.append(
            f"    {n['player_name']} (id {n['player_id']}, team {n['team_id']}, {_num(n['minutes'], 0)} min) "
            f"score {_num(n['score'])}; shared: {shared or 'none'}; biggest difference: {gap}"
        )
    out.append(
        f"  after: {_num(after['minutes'], 0)} minutes, VAEP/90 {_num(after['vaep90'])}, percentile "
        f"{_num(after['percentile'], 1)}, hit {_yes(after['hit'])}"
        + (", barely played" if after["barely_played"] else "")
    )
    if "vaep_danger90" in after:
        out.append(
            f"    with danger stopped (added later): {_num(after['vaep_danger90'])} per 90, percentile "
            f"{_num(after['percentile_danger'], 1)}, hit {_yes(after['hit_danger'])}"
        )
    values = ", ".join(f"{m['metric_id']} {_num(m['value'])}" for m in after["key_metrics"])
    out.append(f"    description only: {after['goals']} goals, {after['assists']} assists; per 90: {values}")
    out.append(f"  label: {p['label']}")
    return out


def render(results: Mapping[str, Any]) -> str:
    v = results["verdict"]
    names = {p["player_id"]: p["player_name"] for p in results["players"]}
    out = [
        f"Would ScoutLens have found them? {results['case_study_id']}",
        f"Freeze {results['freeze_date']}, {results['comp_season']}; top {results['picks_per_group']} per group; "
        f"hit = percentile {results['hit_percentile']}+ among peers.",
        "",
        f"Verdict: {HEADLINES[v['headline']]} Shortlist {'passes' if v['passes'] else 'fails'}.",
        f"  chance of random doing as well: {_pct(v['random_p'])} ({v['hits_needed']} hits needed)",
        f"  beats random {_yes(v['beats_random'])}, goals plus assists {_yes(v['beats_goals_assists'])}, "
        f"most minutes {_yes(v['beats_most_minutes'])}",
        f"  found: {', '.join(names[i] for i in v['found']) or 'none'}; "
        f"not found: {', '.join(names[i] for i in v['missed']) or 'none'}",
    ]
    out += [f"  ahead of {rule}, but not proven" for rule in v["ahead_not_proven"]]
    w = results["whole_ranking"]
    out += ["", "Whole-ranking check (every outfield peer)"]
    for view, r in (("vaep", w), ("vaep_no_shots", w["no_shots"])):
        out.append(f"  {VIEW_LABELS[view]}: r = {_num(r['r'])} (95% {_num(r['lo'])} to {_num(r['hi'])}), n = {r['n']}")
    if not v["passes"] and w["lo"] is not None and w["lo"] > 0:
        out.append("  The ranking carries some signal. That does not change the No.")
    out += ["", "Groups"]
    out += _table(
        ("group", "eligible", "peers", "hits among peers"),
        [
            (
                g["position_group"],
                g["eligible"],
                g["peers"],
                "-" if g["hits_among_peers"] is None else g["hits_among_peers"],
            )
            for g in results["groups"]
        ],
    )
    out += _rates(results)
    out += _picks(results)
    out += ["", "The three players"]
    for p in results["players"]:
        out += _player(p, results["picks_per_group"])
    out += ["", "Details settled before any result was seen"]
    out += [f"  {i}. {text}" for i, text in enumerate(DETAILS, start=1)]
    return "\n".join(out)


def render_check(results: Mapping[str, Any], sizes: Mapping[str, Any]) -> str:
    """Counts and sizes only."""
    out = ["Check run: every step ran. Sizes and counts only; nothing was written.", ""]
    out += _table(
        ("group", "450+ before", "900+ before", "450+ after"),
        [(g, *sizes["pools"][g]) for g in rules.GROUPS],
    )
    picks = {rule: sum(p["rule"] == rule for p in results["picks"]) for rule in _ranked(results)}
    out += [
        "",
        f"eligible outfield players: {sizes['outfield_eligible']}",
        f"whole-ranking peers: {results['whole_ranking']['n']}",
        f"percentiles matching the frozen build: {sizes['reconciled']} group and metric pairs",
        f"named players matched: {sizes['names_matched']} of {len(rules.THREE)}",
        "pick rows: " + ", ".join(f"{rule} {n}" for rule, n in picks.items()),
        f"rate rows: {len(results['rates'])}",
        f"player blocks: {len(results['players'])}",
    ]
    return "\n".join(out)
