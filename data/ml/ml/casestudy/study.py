"""Puts the rules together: the main result, the sensitivity checks and the three players.

Design position: takes frames in and returns the results dictionary, with no file or database access, so the whole
study runs on an invented league in the tests. Only the picks and the three players appear in the result; everyone
else is a count.
"""

from __future__ import annotations

import hashlib
import json
import math
from collections.abc import Mapping
from dataclasses import dataclass
from functools import partial
from typing import Any

import numpy as np
import pandas as pd

from ml.casestudy import chance, rules, score, similar
from ml.common.bootstrap import bootstrap_draws, paired_difference, percentile_interval


@dataclass
class StudyData:
    """What the scorer reads. "before" frames come from the frozen build, "after" frames from the normal one."""

    season: pd.DataFrame  # player_id, team_id, minutes, position_group
    season_metric: pd.DataFrame  # player_id, metric_id, total, per90, percentile
    before_counts: pd.DataFrame  # player_id, metric_id, total
    before_shots: pd.DataFrame  # player_id, is_goal
    vectors: list[dict[str, Any]]  # player_id, position_group, z, zw
    players: pd.DataFrame  # player_id, name, nickname
    dims: dict[str, list[str]]
    key_dims: dict[str, list[str]]
    after_minutes: pd.DataFrame  # player_id, minutes
    after_counts: pd.DataFrame  # player_id, metric_id, total
    after_shots: pd.DataFrame  # player_id, is_goal
    after_events: pd.DataFrame  # player_id, type, outcome, x, y
    xt_grid: Mapping[str, Any]


@dataclass
class Evaluation:
    """One set of picks and what happened to them."""

    players: pd.DataFrame  # the eligible players
    table: pd.DataFrame  # key-metric percentiles
    values: dict[str, pd.Series]  # rule -> the value it ranks on
    ranked: dict[str, dict[str, list[int]]]  # rule -> group -> ids, best first
    picks: dict[str, dict[str, list[int]]]
    outcome: pd.DataFrame


def evaluate(
    data: StudyData,
    everyone: pd.DataFrame,
    min_before: float = rules.MIN_MINUTES_BEFORE,
    top_n: int = rules.PICKS_PER_GROUP,
    hit_line: float = rules.HIT_PERCENTILE,
    additions: bool = True,
    danger: pd.Series | None = None,
) -> Evaluation:
    players = score.eligible(everyone, min_before)
    table = score.metric_percentiles(players, data.season_metric)
    before = data.before_counts
    values = {
        "scoutlens": score.scores(players, table),
        "goals_assists": score.goals_assists(data.before_shots, before, players.index),
        "most_minutes": players["minutes"],
        "first_half_vaep": score.vaep_per90(players["minutes"], before),
    }
    ranked: dict[str, dict[str, list[int]]] = {}
    for rule in rules.RANKED_RULES:
        # Goalkeepers are picked by the ScoutLens rule only, and never counted.
        groups = rules.GROUPS if rule == rules.RULE_SCOUTLENS else rules.OUTFIELD
        ranked[rule] = {
            g: score.order(values[rule][players["position_group"] == g], players["minutes"]) for g in groups
        }
    if additions:
        ranked[rules.RULE_COMBINED] = {
            g: score.take_turns(ranked[rules.RULE_SCOUTLENS][g], ranked["goals_assists"][g]) for g in rules.OUTFIELD
        }
    picks = {rule: {g: ids[:top_n] for g, ids in by_group.items()} for rule, by_group in ranked.items()}
    result = score.outcome(players, players.index, data.after_minutes, data.after_counts, hit_line, danger)
    return Evaluation(players, table, values, ranked, picks, result)


def _rate_rows(
    ev: Evaluation, check: str, view: str, drop_barely: bool, n_boot: int
) -> tuple[list[dict[str, Any]], np.ndarray]:
    """The rows of one check and view, and the distribution of random picks matched to ScoutLens."""
    _, _, hit = score.COLUMNS[view]
    outfield = ev.players[ev.players["position_group"].isin(rules.OUTFIELD)].sort_index()
    ids = outfield.index
    result = ev.outcome.loc[ids]
    y = result[hit].to_numpy(dtype=float)
    preds: dict[str, np.ndarray] = {}
    draws_of: dict[str, list[tuple[int, int, int]]] = {}
    for rule in ev.picks:
        picked: set[int] = set()
        groups = []
        for group in rules.OUTFIELD:
            chosen = ev.picks[rule][group]
            in_group = result[(outfield["position_group"] == group).to_numpy()]
            if drop_barely:
                chosen = [i for i in chosen if not ev.outcome.loc[i, "barely_played"]]
                population = int(in_group["peer"].sum())
            else:
                population = len(in_group)
            picked.update(chosen)
            groups.append((population, int(in_group[hit].sum()), len(chosen)))
        preds[rule] = ids.isin(list(picked)).astype(float)
        draws_of[rule] = groups

    point, draws = score.rate_draws(y, preds, outfield["team_id"].to_numpy(), n_boot, rules.SEED)
    pmfs = {rule: chance.hit_distribution(groups) for rule, groups in draws_of.items()}
    rows: dict[str, dict[str, Any]] = {}
    for rule in ev.picks:
        n_picks = int(preds[rule].sum())
        n_hits = int((y * preds[rule]).sum())
        lo, hi = percentile_interval(draws[rule]["rate"])
        rows[rule] = {
            "check": check,
            "view": view,
            "rule": rule,
            "picks": n_picks,
            "hits": n_hits,
            "rate": point[rule]["rate"],
            "lo": lo,
            "hi": hi,
            "random_p": chance.at_least(pmfs[rule], n_hits),
        }
        for baseline in rules.BASELINES:
            d = paired_difference(draws, point, rule, baseline, "rate") if rule == rules.RULE_SCOUTLENS else None
            rows[rule][f"minus_{baseline}"] = d["estimate"] if d else None
            rows[rule][f"minus_{baseline}_lo"] = d["lo"] if d else None
            rows[rule][f"minus_{baseline}_hi"] = d["hi"] if d else None

    pmf = pmfs[rules.RULE_SCOUTLENS]
    n_picks = sum(n for _, _, n in draws_of[rules.RULE_SCOUTLENS])
    expected = chance.expected_hits(pmf)
    low, high = chance.central_range(pmf)

    def per_pick(k: float) -> float:
        return k / n_picks if n_picks else float("nan")

    rows["random"] = {
        "check": check,
        "view": view,
        "rule": "random",
        "picks": n_picks,
        "hits": expected,
        "rate": per_pick(expected),
        "lo": per_pick(low),
        "hi": per_pick(high),
        "random_p": None,
    }
    for baseline in rules.BASELINES:
        for suffix in ("", "_lo", "_hi"):
            rows["random"][f"minus_{baseline}{suffix}"] = None
    order = [*rules.RULES, *([rules.RULE_COMBINED] if rules.RULE_COMBINED in rows else [])]
    return [rows[rule] for rule in order], pmf


def whole_ranking(ev: Evaluation, view: str, n_boot: int) -> dict[str, Any]:
    """Section 7: score percentile against outcome percentile among every outfield peer."""
    _, outcome_percentile, _ = score.COLUMNS[view]
    values = ev.values[rules.RULE_SCOUTLENS]
    peers = ev.players[
        ev.players["position_group"].isin(rules.OUTFIELD) & ev.outcome["peer"] & values.notna()
    ].sort_index()
    x = np.empty(len(peers))
    for group in rules.OUTFIELD:
        mask = (peers["position_group"] == group).to_numpy()
        x[mask] = score.percentiles(values.loc[peers.index[mask]].to_numpy())
    y = ev.outcome.loc[peers.index, outcome_percentile].to_numpy(dtype=float)
    draws = bootstrap_draws(y, {"r": x}, peers["team_id"].to_numpy(), n_boot, rules.SEED, {"r": score.pearson})
    lo, hi = percentile_interval(draws["r"]["r"])
    return {"n": len(peers), "r": score.pearson(y, x), "lo": lo, "hi": hi}


def _display_names(players: pd.DataFrame) -> dict[int, str]:
    return {
        int(r.player_id): r.nickname if isinstance(r.nickname, str) and r.nickname else r.name
        for r in players.itertuples()
    }


def _pick_rows(data: StudyData, ev: Evaluation, names: Mapping[int, str]) -> list[dict[str, Any]]:
    prevented = score.totals(data.after_counts, "gk_goals_prevented", ev.players.index)
    rows = []
    for rule, by_group in ev.picks.items():
        # The combined list ranks on no value of its own.
        value_of = ev.values.get(rule)
        for group, ids in by_group.items():
            counted = group in rules.OUTFIELD
            for rank, i in enumerate(ids, start=1):
                after = ev.outcome.loc[i]
                views = [columns for columns in score.COLUMNS.values() if columns[0] in after]
                row = {
                    "rule": rule,
                    "position_group": group,
                    "rank": rank,
                    "player_id": i,
                    "player_name": names[i],
                    "team_id": int(ev.players.loc[i, "team_id"]),
                    "score": None if value_of is None else float(value_of.loc[i]),
                    "minutes_before": float(ev.players.loc[i, "minutes"]),
                    "minutes_after": float(after["minutes_after"]),
                    "barely_played": bool(after["barely_played"]),
                    "counted": counted,
                }
                for value, percentile, hit in views:
                    row[value] = after[value] if counted else None
                    row[percentile] = after[percentile] if counted else None
                    row[hit] = bool(after[hit]) if counted else None
                minutes = after["minutes_after"]
                row["gk_goals_prevented90"] = 90.0 * prevented.loc[i] / minutes if not counted and minutes > 0 else None
                rows.append(row)
    return rows


def _after_value(counts: pd.DataFrame, metric: str, player_id: int, minutes: float) -> float | None:
    ids = pd.Index([player_id])

    def total(metric_id: str) -> float:
        return float(score.totals(counts, metric_id, ids).iloc[0])

    if metric in rules.RATES:
        numerator, denominator = rules.RATES[metric]
        attempts = total(denominator)
        return 100.0 * total(numerator) / attempts if attempts > 0 else None
    return 90.0 * total(metric) / minutes if minutes > 0 else None


def _player_block(
    data: StudyData,
    ev: Evaluation,
    everyone: pd.DataFrame,
    names: Mapping[int, str],
    key: str,
    player_id: int,
    danger: pd.Series | None,
) -> dict[str, Any]:
    """Section 9 for one of the three, found or not."""
    mine = everyone.loc[[player_id]]
    row = mine.iloc[0]
    group = row["position_group"] if isinstance(row["position_group"], str) else None
    ids = ev.ranked[rules.RULE_SCOUTLENS].get(group, []) if group else []
    rank = ids.index(player_id) + 1 if player_id in ids else None
    found = rank is not None and rank <= rules.PICKS_PER_GROUP

    key_metrics = []
    for metric in rules.KEY_METRICS.get(group or "", []):
        stored = data.season_metric[
            (data.season_metric["player_id"] == player_id) & (data.season_metric["metric_id"] == metric)
        ]
        ranked = ev.table[(ev.table["player_id"] == player_id) & (ev.table["metric_id"] == metric)]
        column = "total" if metric in rules.RATES else "per90"
        key_metrics.append(
            {
                "metric_id": metric,
                "value": float(stored[column].iloc[0]) if len(stored) else None,
                "percentile": float(ranked["percentile"].iloc[0]) if len(ranked) else None,
            }
        )

    method, neighbours = None, []
    by_id = {v["player_id"]: {**v, "name": names[v["player_id"]]} for v in data.vectors}
    if player_id in by_id and group in data.dims:
        others = [v for v in by_id.values() if v["position_group"] == group]
        method, near = similar.neighbours(by_id[player_id], others, data.dims[group], data.key_dims.get(group, []))
        for n in near:
            other = n["player_id"]
            neighbours.append(
                {
                    "player_id": other,
                    "player_name": names[other],
                    "team_id": int(everyone.loc[other, "team_id"]),
                    "minutes": float(everyone.loc[other, "minutes"]),
                    "score": n["score"],
                    "shared_strengths": n["shared_strengths"],
                    "biggest_difference": n["biggest_difference"],
                }
            )

    if player_id in ev.outcome.index:
        after = ev.outcome.loc[player_id]
    else:
        after = score.outcome(mine, [], data.after_minutes, data.after_counts, rules.HIT_PERCENTILE, danger).iloc[0]
    minutes = float(after["minutes_after"])
    one = pd.Index([player_id])
    added = (
        {}
        if danger is None
        else {
            "vaep_danger90": after["vaep_danger90"],
            "percentile_danger": after["percentile_danger"],
            "hit_danger": bool(after["hit_danger"]),
        }
    )
    return {
        "key": key,
        "player_id": player_id,
        "player_name": names[player_id],
        "position_group": group,
        "team_id": int(row["team_id"]),
        "minutes_before": float(row["minutes"]),
        "rank": rank,
        "pool_size": len(ids),
        "score": float(ev.values[rules.RULE_SCOUTLENS].loc[player_id]) if rank is not None else None,
        "key_metrics": key_metrics,
        "found": found,
        "in_top_3": rank is not None and rank <= rules.SENSITIVITY_TOP_N,
        "also_picked_by": [
            rule
            for rule in rules.RANKED_RULES
            if rule != rules.RULE_SCOUTLENS and player_id in ev.picks[rule].get(group or "", [])
        ],
        "similar_method": method,
        "similar": neighbours,
        "after": {
            "minutes": minutes,
            "vaep90": after["vaep90"],
            "percentile": after["percentile"],
            "hit": bool(after["hit"]),
            "barely_played": bool(after["barely_played"]),
            **added,
            "goals": int(score.goals(data.after_shots, one).iloc[0]),
            "assists": int(score.totals(data.after_counts, "assists", one).iloc[0]),
            "key_metrics": [
                {"metric_id": m, "value": _after_value(data.after_counts, m, player_id, minutes)}
                for m in rules.KEY_METRICS.get(group or "", [])
            ],
        },
        "label": score.label(found, bool(after["hit"])),
    }


def pool_sizes(everyone: pd.DataFrame, ev: Evaluation) -> dict[str, tuple[int, int, int]]:
    """Per group: 450+ minutes before, 900+, and 450 pool members with 450+ after (protocol section 3)."""
    wide = score.eligible(everyone, rules.SENSITIVITY_MIN_BEFORE)["position_group"]
    return {
        g: (
            int((ev.players["position_group"] == g).sum()),
            int((wide == g).sum()),
            int(((ev.players["position_group"] == g) & ev.outcome["peer"]).sum()),
        )
        for g in rules.GROUPS
    }


def clean(value: Any) -> Any:
    """Plain JSON types, floats to 6 decimals, and null for a figure that does not exist."""
    if isinstance(value, dict):
        return {k: clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, (bool, np.bool_)):
        return bool(value)
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        return round(float(value), 6) if math.isfinite(value) else None
    return value


def case_study_id(body: Mapping[str, Any]) -> str:
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "case-" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:8]


def run_study(
    data: StudyData,
    n_boot: int = rules.N_BOOT,
    expected_pools: Mapping[str, tuple[int, int, int]] | None = None,
    additions: bool = True,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """(results, sizes). Stops if the pools, the percentiles or the three names are not what the protocol says.

    `additions` is off only in the tests, to show that what was added later changes no earlier figure.
    """
    everyone = score.player_table(data.season)

    danger = score.danger_stopped(data.after_events, data.xt_grid) if additions else None
    views = (*rules.VIEWS, *([rules.ADDED_VIEW] if additions else []))

    scored = partial(evaluate, data, everyone, additions=additions, danger=danger)
    main = scored()
    reconciled = score.reconcile(main.table)
    pools = pool_sizes(everyone, main)
    if expected_pools is not None:
        wrong = [g for g in rules.GROUPS if tuple(expected_pools[g]) != pools[g]]
        if wrong:
            detail = ", ".join(f"{g}: {pools[g]} against {tuple(expected_pools[g])}" for g in wrong)
            raise ValueError(f"pool sizes differ from protocol section 3 ({detail})")

    ids: dict[str, int] = {}
    for key, (first, last) in rules.THREE.items():
        matches = score.match_name(data.players, first, last)
        if len(matches) != 1:
            raise ValueError(f"expected exactly one player for key {key}, found {len(matches)}")
        if matches[0] not in everyone.index:
            raise ValueError(f"the player for key {key} has no minutes before the freeze")
        ids[key] = matches[0]

    checks = {
        "main": main,
        "eligible_900": scored(min_before=rules.SENSITIVITY_MIN_BEFORE),
        "top_3": scored(top_n=rules.SENSITIVITY_TOP_N),
        "hit_line_75": scored(hit_line=rules.SENSITIVITY_HIT_LINES[0]),
        "hit_line_50": scored(hit_line=rules.SENSITIVITY_HIT_LINES[1]),
        "without_barely_played": main,
    }
    rates: list[dict[str, Any]] = []
    pmfs: dict[tuple[str, str], np.ndarray] = {}
    for check in rules.CHECKS:
        for view in views:
            rows, pmf = _rate_rows(checks[check], check, view, check == "without_barely_played", n_boot)
            rates += rows
            pmfs[check, view] = pmf

    headline_rows = {r["rule"]: r for r in rates if r["check"] == "main" and r["view"] == "vaep"}
    ours = headline_rows[rules.RULE_SCOUTLENS]
    found = {k: i for k, i in ids.items() if any(i in chosen for chosen in main.picks[rules.RULE_SCOUTLENS].values())}
    result = score.verdict(
        ours["hits"],
        {rule: headline_rows[rule]["hits"] for rule in rules.BASELINES},
        ours["random_p"],
        chance.hits_needed(pmfs["main", "vaep"], rules.ALPHA),
        list(found.values()),
        [i for k, i in ids.items() if k not in found],
        {rule: (ours[f"minus_{rule}_lo"], ours[f"minus_{rule}_hi"]) for rule in rules.BASELINES},
    )

    groups = []
    for group in rules.GROUPS:
        mine = main.players["position_group"] == group
        groups.append(
            {
                "position_group": group,
                "eligible": int(mine.sum()),
                "peers": int((mine & main.outcome["peer"]).sum()),
                "hits_among_peers": int((mine & main.outcome["hit"]).sum()) if group in rules.OUTFIELD else None,
            }
        )

    names = _display_names(data.players)
    body = clean(
        {
            "freeze_date": rules.FREEZE_DATE,
            "comp_season": rules.COMP_SEASON,
            "picks_per_group": rules.PICKS_PER_GROUP,
            "min_minutes_before": rules.MIN_MINUTES_BEFORE,
            "min_minutes_after": rules.MIN_MINUTES_AFTER,
            "hit_percentile": rules.HIT_PERCENTILE,
            "groups": groups,
            "verdict": result,
            "whole_ranking": {
                **whole_ranking(main, "vaep", n_boot),
                "no_shots": whole_ranking(main, "vaep_no_shots", n_boot),
            },
            "rates": rates,
            "picks": _pick_rows(data, main, names),
            "players": [_player_block(data, main, everyone, names, k, i, danger) for k, i in ids.items()],
        }
    )
    results = {"case_study_id": case_study_id(body), **body, "scored_against": {}}
    sizes = {
        "pools": pools,
        "reconciled": reconciled,
        "names_matched": len(ids),
        "outfield_eligible": int(main.players["position_group"].isin(rules.OUTFIELD).sum()),
    }
    return results, sizes
