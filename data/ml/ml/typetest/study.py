"""Puts the rules of the type test together. Section numbers are those of docs/type-test/PROTOCOL.md.

Design position: takes frames in and returns the results dictionary, with no file or database access, so the whole test
runs on invented leagues. The unit is a player in a league: every pool, pick, peer and outcome is worked out within one
league, and only the rows of the bootstrap and the draws of the random odds are put together. What the protocol takes
from the first case study is its code, imported from ml.casestudy.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

from ml.casestudy import chance, score
from ml.casestudy import rules as base
from ml.casestudy.study import clean
from ml.common.bootstrap import paired_difference, percentile_interval
from ml.typetest import rule, rules

OUTFIELD = base.OUTFIELD


@dataclass
class LeagueData:
    """One league. The first four come from the frozen build, the "after" frames from the full-season one."""

    season: pd.DataFrame  # player_id, team_id, minutes, position_group
    season_metric: pd.DataFrame  # player_id, metric_id, total, per90, percentile
    before_counts: pd.DataFrame  # player_id, metric_id, total
    before_shots: pd.DataFrame  # player_id, is_goal
    after_minutes: pd.DataFrame  # player_id, minutes
    after_counts: pd.DataFrame  # player_id, metric_id, total


@dataclass
class League:
    """One league's picks by every rule, and what happened to them."""

    players: pd.DataFrame  # the eligible outfield players
    picks: dict[str, dict[str, list[int]]]  # rule -> group -> ids, best first
    types: dict[int, dict[str, Any]]  # player -> the type the shortlist rule shows them with, for everyone listed
    outcome: pd.DataFrame
    lasted: pd.Series  # still in the top third for their own type after the freeze
    reconciled: int


def type_table(players: pd.DataFrame, season_metric: pd.DataFrame) -> pd.DataFrame:
    """The percentiles of the types' metrics, worked out again next to the ones the frozen build stored.

    Columns: player_id, metric_id, position_group, stored, percentile.
    """
    out = []
    for group in OUTFIELD:
        ids = players.index[players["position_group"] == group]
        for metric in rules.metrics_of(group):
            rows = season_metric[(season_metric["metric_id"] == metric) & season_metric["player_id"].isin(ids)]
            value = rows["total" if metric in rules.RATES else "per90"].to_numpy(dtype=float)
            stored = rows["percentile"].to_numpy(dtype=float)
            pool = ~np.isnan(stored) & ~np.isnan(value)
            percentile = np.full(len(rows), np.nan)
            if pool.sum() >= base.MIN_POOL_SIZE:
                sign = -1.0 if metric in rules.LOWER_BETTER else 1.0
                percentile[pool] = score.percentiles(sign * value[pool])
            out.append(
                pd.DataFrame(
                    {
                        "player_id": rows["player_id"].to_numpy(),
                        "metric_id": metric,
                        "position_group": group,
                        "stored": stored,
                        "percentile": percentile,
                    }
                )
            )
    return pd.concat(out, ignore_index=True)


def _percentiles_by_player(table: pd.DataFrame) -> dict[int, dict[str, float]]:
    found: dict[int, dict[str, float]] = {}
    for row in table[table["percentile"].notna()].itertuples():
        found.setdefault(int(row.player_id), {})[row.metric_id] = float(row.percentile)
    return found


def _as_players(players: pd.DataFrame, percentiles: Mapping[int, Mapping[str, float]]) -> list[dict[str, Any]]:
    return [
        {"player_id": int(i), "minutes": float(minutes), "percentiles": percentiles.get(int(i), {})}
        for i, minutes in players["minutes"].items()
    ]


def after_percentiles(
    players: pd.DataFrame, after_minutes: pd.DataFrame, after_counts: pd.DataFrame
) -> dict[int, dict[str, float]]:
    """Section 11: the types' metrics after the freeze, ranked among the peers of the same league and position."""
    minutes = after_minutes.groupby("player_id")["minutes"].sum().reindex(players.index, fill_value=0.0).astype(float)
    totals: dict[str, pd.Series] = {}

    def total(metric: str, ids: pd.Index) -> pd.Series:
        if metric not in totals:
            totals[metric] = score.totals(after_counts, metric, players.index)
        return totals[metric].loc[ids]

    out: dict[int, dict[str, float]] = {}
    for group in OUTFIELD:
        ids = players.index[(players["position_group"] == group) & (minutes >= base.MIN_MINUTES_AFTER)]
        for metric in rules.metrics_of(group):
            if metric in rules.RATES:
                numerator, denominator, needed = rules.RATES[metric]
                attempts = total(denominator, ids)
                value = 100.0 * total(numerator, ids) / attempts.where(attempts >= needed)
            else:
                value = 90.0 * total(metric, ids) / minutes.loc[ids]
            value = value.dropna()
            if len(value) < base.MIN_POOL_SIZE:
                continue
            sign = -1.0 if metric in rules.LOWER_BETTER else 1.0
            for i, percentile in zip(value.index, score.percentiles(sign * value.to_numpy(dtype=float))):
                out.setdefault(int(i), {})[metric] = float(percentile)
    return out


def still_top_third(
    players: pd.DataFrame, types: Mapping[int, Mapping[str, Any]], percentiles: Mapping[int, Mapping[str, float]]
) -> pd.Series:
    """For each player with a type: in the top third of that type's score among the peers who can be scored.

    Floors do not apply. A player with no score, which includes anyone who barely played, is not.
    """
    lasted = pd.Series(False, index=pd.Index(sorted(types), name="player_id"))
    for group in OUTFIELD:
        in_group = set(players.index[players["position_group"] == group])
        for player_type in rules.types_of(group):
            values = {
                i: value
                for i in sorted(in_group & set(percentiles))
                if (value := rule.weighted_average(percentiles[i], player_type["weights"])) is not None
            }
            ranks = dict(zip(values, score.percentiles(list(values.values()))))
            for i, shown in types.items():
                if shown["type_id"] == player_type["id"] and i in ranks:
                    lasted.loc[i] = round(ranks[i], score.PERCENTILE_PLACES) >= base.HIT_PERCENTILE
    return lasted


def evaluate_league(data: LeagueData) -> League:
    everyone = score.eligible(score.player_table(data.season), base.MIN_MINUTES_BEFORE)
    players = everyone[everyone["position_group"].isin(OUTFIELD)]

    key_table = score.metric_percentiles(players, data.season_metric)
    types_table = type_table(players, data.season_metric)
    reconciled = score.reconcile(key_table) + score.reconcile(types_table)
    values = {
        "equal_average": score.scores(players, key_table),
        "goals_assists": score.goals_assists(data.before_shots, data.before_counts, players.index),
        "most_minutes": players["minutes"],
    }

    percentiles = _percentiles_by_player(types_table)
    picks: dict[str, dict[str, list[int]]] = {name: {} for name in rules.RANKED_RULES}
    types: dict[int, dict[str, Any]] = {}
    for group in OUTFIELD:
        in_group = players[players["position_group"] == group]
        listed = rule.shortlist(_as_players(in_group, percentiles), rules.types_of(group), len(in_group))
        types.update({p["player_id"]: p for p in listed})
        picks[rules.RULE_TYPES][group] = [p["player_id"] for p in listed[: base.PICKS_PER_GROUP]]
        for name, value in values.items():
            ranked = score.order(value.loc[in_group.index], players["minutes"])
            picks[name][group] = ranked[: base.PICKS_PER_GROUP]

    outcome = score.outcome(players, players.index, data.after_minutes, data.after_counts, base.HIT_PERCENTILE)
    lasted = still_top_third(players, types, after_percentiles(players, data.after_minutes, data.after_counts))
    return League(players, picks, types, outcome, lasted, reconciled)


def unit_table(leagues: Mapping[str, League]) -> pd.DataFrame:
    """One row per eligible player in a league, sorted by comp_season then player_id, with who picked whom."""
    out = []
    for comp_season in sorted(leagues):
        league = leagues[comp_season]
        ids = league.players.index.sort_values()
        rows = league.outcome.loc[ids, ["hit", "hit_no_shots", "barely_played", "peer"]].copy()
        rows["comp_season"] = comp_season
        rows["player_id"] = ids
        rows["team_id"] = league.players.loc[ids, "team_id"]
        rows["position_group"] = league.players.loc[ids, "position_group"]
        for name, by_group in league.picks.items():
            rows[name] = ids.isin([i for chosen in by_group.values() for i in chosen])
        out.append(rows)
    return pd.concat(out, ignore_index=True)


def draw_groups(units: pd.DataFrame, name: str, hit: str) -> list[tuple[int, int, int]]:
    """(players, hits among them, picks of the rule) for each league and position: 15 groups with three leagues."""
    grouped = units.groupby(["comp_season", "position_group"], sort=True)
    return [(len(g), int(g[hit].sum()), int(g[name].sum())) for _, g in grouped]


def stratified_draws(
    y: np.ndarray, preds: Mapping[str, np.ndarray], clubs: np.ndarray, leagues: np.ndarray, n_boot: int, seed: int
) -> dict[str, dict[str, np.ndarray]]:
    """Every rule's hit rate over resamples of whole clubs, drawn with replacement within each league.

    With one league these are the draws of ml.common.bootstrap.bootstrap_draws.
    """
    strata = []
    for league in np.unique(leagues):
        rows = np.flatnonzero(leagues == league)
        strata.append([rows[clubs[rows] == club] for club in np.unique(clubs[rows])])
    rng = np.random.default_rng(seed)
    out = {name: {"rate": np.empty(n_boot)} for name in preds}
    for b in range(n_boot):
        idx = np.concatenate([members[g] for members in strata for g in rng.integers(0, len(members), len(members))])
        for name, p in preds.items():
            out[name]["rate"][b] = score.rate_metric(y[idx], p[idx])
    return out


def rate_rows(units: pd.DataFrame, view: str, n_boot: int) -> tuple[list[dict[str, Any]], np.ndarray]:
    """The rows of one view, and the distribution of random picks matched to the types rule."""
    hit = score.VIEW_COLUMNS[view][2]
    y = units[hit].to_numpy(dtype=float)
    preds = {name: units[name].to_numpy(dtype=float) for name in rules.RANKED_RULES}
    point = {name: {"rate": score.rate_metric(y, p)} for name, p in preds.items()}
    draws = stratified_draws(y, preds, units["team_id"].to_numpy(), units["comp_season"].to_numpy(), n_boot, base.SEED)
    pmfs = {name: chance.hit_distribution(draw_groups(units, name, hit)) for name in rules.RANKED_RULES}
    out = []
    for name in rules.RANKED_RULES:
        n_hits = int(units.loc[units[name], hit].sum())
        lo, hi = percentile_interval(draws[name]["rate"])
        stayed = units[units[name] & ~units["barely_played"]]
        row: dict[str, Any] = {
            "view": view,
            "rule": name,
            "picks": int(units[name].sum()),
            "hits": n_hits,
            "rate": point[name]["rate"],
            "lo": lo,
            "hi": hi,
            "random_p": chance.at_least(pmfs[name], n_hits),
            "picks_played": len(stayed),
            "hits_played": int(stayed[hit].sum()),
        }
        if name == rules.RULE_TYPES:
            for other in rules.BASELINES:
                d = paired_difference(draws, point, name, other, "rate")
                row |= {f"minus_{other}": d["estimate"], f"minus_{other}_lo": d["lo"], f"minus_{other}_hi": d["hi"]}
        out.append(row)

    pmf = pmfs[rules.RULE_TYPES]
    n_picks = int(units[rules.RULE_TYPES].sum())
    low, high = chance.central_range(pmf)
    expected = chance.expected_hits(pmf)
    out.append(
        {
            "view": view,
            "rule": "random",
            "picks": n_picks,
            "hits": expected,
            "rate": expected / n_picks,
            "lo": low / n_picks,
            "hi": high / n_picks,
            "random_p": None,
        }
    )
    return out, pmf


def verdict(
    hits: int,
    baseline_hits: Mapping[str, int],
    random_p: float,
    needed: int,
    differences: Mapping[str, tuple[float, float]],
) -> dict[str, Any]:
    """Sections 10 and 12. `differences` holds the interval of types minus each rule to beat."""
    beats_random = random_p < base.ALPHA
    beats = {name: hits > baseline_hits[name] for name in rules.TO_BEAT}
    passes = beats_random and all(beats.values())
    unproven = [name for name in rules.TO_BEAT if passes and differences[name][0] <= 0 <= differences[name][1]]
    return {
        "passes": bool(passes),
        "beats_random": bool(beats_random),
        "beats_equal_average": bool(beats["equal_average"]),
        "beats_goals_assists": bool(beats["goals_assists"]),
        "random_p": float(random_p),
        "hits_needed": int(needed),
        "ahead_not_proven": unproven,
        "target_rule": "by_type" if passes else "all_round",
        "claim": rules.PASS_CLAIM if passes else rules.FAIL_CLAIM,
    }


def _by_league(units: pd.DataFrame) -> list[dict[str, Any]]:
    out = []
    for comp_season, mine in units.groupby("comp_season", sort=True):
        for name in rules.RANKED_RULES:
            picked = mine[mine[name]]
            out.append(
                {
                    "comp_season": comp_season,
                    "rule": name,
                    "picks": len(picked),
                    "hits": int(picked["hit"].sum()),
                    "hits_no_shots": int(picked["hit_no_shots"].sum()),
                }
            )
    return out


def _pick_rows(leagues: Mapping[str, League], names: Mapping[int, str]) -> list[dict[str, Any]]:
    rows = []
    for comp_season in sorted(leagues):
        league = leagues[comp_season]
        for name in rules.RANKED_RULES:
            for group, ids in league.picks[name].items():
                for rank, i in enumerate(ids, start=1):
                    after = league.outcome.loc[i]
                    row = {
                        "rule": name,
                        "comp_season": comp_season,
                        "position_group": group,
                        "rank": rank,
                        "player_id": i,
                        "player_name": names[i],
                        "team_id": int(league.players.loc[i, "team_id"]),
                        "minutes_before": float(league.players.loc[i, "minutes"]),
                        "minutes_after": float(after["minutes_after"]),
                        "barely_played": bool(after["barely_played"]),
                    }
                    for value, percentile, hit in score.VIEW_COLUMNS.values():
                        row |= {value: after[value], percentile: after[percentile], hit: bool(after[hit])}
                    if name == rules.RULE_TYPES:
                        shown = league.types[i]
                        row |= {
                            "type_id": shown["type_id"],
                            "place": shown["place"],
                            "score": shown["score"],
                            "lasted": bool(league.lasted.loc[i]),
                        }
                    rows.append(row)
    return rows


def _by_type(picks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    mine = [p for p in picks if p["rule"] == rules.RULE_TYPES]
    out = []
    for player_type in rules.TYPES:
        of_type = [p for p in mine if p["type_id"] == player_type["id"]]
        out.append(
            {
                "type_id": player_type["id"],
                "picks": len(of_type),
                **{key: sum(p[key] for p in of_type) for key in ("hit", "hit_no_shots", "barely_played", "lasted")},
            }
        )
    return out


def _lasting(leagues: Mapping[str, League], units: pd.DataFrame) -> dict[str, int]:
    """Section 11: the picks, and everyone eligible who has a type."""
    lasted = {(c, int(i)) for c, league in leagues.items() for i, yes in league.lasted.items() if yes}
    listed = [(c, i) for c, league in leagues.items() for i in league.types]
    picked = units[units[rules.RULE_TYPES]]
    return {
        "picks": len(picked),
        "picks_lasted": sum((c, i) in lasted for c, i in zip(picked["comp_season"], picked["player_id"])),
        "eligible": len(listed),
        "eligible_lasted": len(lasted),
    }


def result_id(body: Mapping[str, Any]) -> str:
    canonical = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return "types-" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:8]


def run_study(
    data: Mapping[str, LeagueData], players: pd.DataFrame, n_boot: int = base.N_BOOT
) -> tuple[dict[str, Any], dict[str, Any]]:
    """(results, sizes). `players` holds player_id, name and nickname. Stops on a pool under 20 (section 2)."""
    leagues = {c: evaluate_league(data[c]) for c in sorted(data)}
    pools = []
    for comp_season, league in leagues.items():
        for group in OUTFIELD:
            mine = league.players["position_group"] == group
            size = int(mine.sum())
            if size < base.MIN_POOL_SIZE:
                raise ValueError(f"only {size} eligible players in {comp_season} {group}: the test stops")
            pools.append(
                {
                    "comp_season": comp_season,
                    "position_group": group,
                    "eligible": size,
                    "peers": int((mine & league.outcome["peer"]).sum()),
                }
            )

    units = unit_table(leagues)
    rates: list[dict[str, Any]] = []
    pmfs: dict[str, np.ndarray] = {}
    for view in base.VIEWS:
        rows, pmfs[view] = rate_rows(units, view, n_boot)
        rates += rows
    main = {r["rule"]: r for r in rates if r["view"] == "vaep"}
    ours = main[rules.RULE_TYPES]
    result = verdict(
        ours["hits"],
        {name: main[name]["hits"] for name in rules.BASELINES},
        ours["random_p"],
        chance.hits_needed(pmfs["vaep"], base.ALPHA),
        {name: (ours[f"minus_{name}_lo"], ours[f"minus_{name}_hi"]) for name in rules.TO_BEAT},
    )

    names = {
        int(r.player_id): r.nickname if isinstance(r.nickname, str) and r.nickname else r.name
        for r in players.itertuples()
    }
    picks = _pick_rows(leagues, names)
    body = clean(
        {
            "freeze_date": base.FREEZE_DATE,
            "comp_seasons": list(leagues),
            "picks_per_group": base.PICKS_PER_GROUP,
            "hit_percentile": base.HIT_PERCENTILE,
            "verdict": result,
            "rates": rates,
            "by_league": _by_league(units),
            "by_type": _by_type(picks),
            "lasting": _lasting(leagues, units),
            "pools": pools,
            "picks": picks,
        }
    )
    sizes = {"reconciled": sum(league.reconciled for league in leagues.values()), "eligible": len(units)}
    return {"type_test_id": result_id(body), **body}, sizes


def illustrate(data: LeagueData, players: pd.DataFrame) -> list[dict[str, Any]]:
    """Section 11: where the three of the first case study come under the types. Its answer was already known."""
    league = evaluate_league(data)
    out = []
    for key, (first, last) in base.THREE.items():
        matches = score.match_name(players, first, last)
        if len(matches) != 1:
            raise ValueError(f"expected exactly one player for key {key}, found {len(matches)}")
        i = matches[0]
        row: dict[str, Any] = {"key": key, "eligible": i in league.players.index, "in_top_5": False}
        if row["eligible"]:
            group = league.players.loc[i, "position_group"]
            row |= {"position_group": group, "in_top_5": i in league.picks[rules.RULE_TYPES][group]}
            shown = league.types.get(i)
            if shown:
                order = [p for p in league.types if league.players.loc[p, "position_group"] == group]
                row |= {"rank": order.index(i) + 1, "type_id": shown["type_id"], "place": shown["place"]}
            after = league.outcome.loc[i]
            row |= {"percentile_after": after["percentile"], "hit": bool(after["hit"])}
        out.append(clean(row))
    return out
