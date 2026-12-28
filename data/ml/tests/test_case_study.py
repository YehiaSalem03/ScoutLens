"""The case study's scoring rules on invented players, with the answers worked out by hand in the comments."""

from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from ml.casestudy import chance, cli, rules, score, similar
from ml.casestudy.study import StudyData, run_study
from ml.common.bootstrap import paired_difference, percentile_interval


def players_frame(rows: list[tuple[int, float, str]]) -> pd.DataFrame:
    """(player_id, minutes, group)"""
    return pd.DataFrame(
        {"minutes": [r[1] for r in rows], "team_id": 1, "position_group": [r[2] for r in rows]},
        index=pd.Index([r[0] for r in rows], name="player_id"),
    )


def counts_frame(rows: list[tuple[int, str, float]]) -> pd.DataFrame:
    return pd.DataFrame(rows, columns=["player_id", "metric_id", "total"])


# --- percentiles, scores and order ------------------------------------------------------------------------------


def test_percentiles_count_half_of_the_ties() -> None:
    # pool of 4: 10 has nobody below and ties only itself: 0.5 / 4. Each 20 has 1 below, 2 ties: (1 + 1) / 4.
    # 30 has 3 below: 3.5 / 4.
    assert score.percentiles([10, 20, 20, 30]).tolist() == [12.5, 50.0, 50.0, 87.5]


def cb_metrics(n: int, short_of_tackles: int | None = None) -> pd.DataFrame:
    """n centre-backs, player i worth i on every key metric; one of them may lack the attempts for tackle success."""
    rows = []
    for metric in rules.KEY_METRICS["CB"]:
        ids = [i for i in range(1, n + 1) if not (metric == "tackle_win_pct" and i == short_of_tackles)]
        stored = score.percentiles(ids)
        for i, p in zip(ids, stored):
            rows.append((i, metric, float(i), float(i), p if len(ids) >= 20 else np.nan))
        if len(ids) < n:
            rows.append((short_of_tackles, metric, 100.0, np.nan, np.nan))
    return pd.DataFrame(rows, columns=["player_id", "metric_id", "total", "per90", "percentile"])


def test_a_missing_rate_is_averaged_over_the_rest() -> None:
    players = players_frame([(i, 900, "CB") for i in range(1, 23)])
    table = score.metric_percentiles(players, cb_metrics(22, short_of_tackles=22))
    assert score.reconcile(table) == 4
    by_metric = table[table["player_id"] == 22].set_index("metric_id")["percentile"]
    assert np.isnan(by_metric["tackle_win_pct"])
    # Player 22 is best of 22 on the other three: 21.5 / 22 = 97.727273. The 100% tackle rate is not in the pool.
    assert score.scores(players, table)[22] == pytest.approx(97.727273)
    # Player 21 is 20.5 / 22 on three, and best of the 21 ranked tacklers: 20.5 / 21.
    assert score.scores(players, table)[21] == pytest.approx(round((3 * 20.5 / 22 + 20.5 / 21) / 4 * 100, 6))


def test_a_pool_under_twenty_has_no_percentiles_and_no_rank() -> None:
    players = players_frame([(i, 900, "CB") for i in range(1, 20)])
    table = score.metric_percentiles(players, cb_metrics(19))
    assert table["percentile"].isna().all()
    assert score.order(score.scores(players, table), players["minutes"]) == []


def test_percentiles_that_disagree_with_the_build_stop_the_run() -> None:
    players = players_frame([(i, 900, "CB") for i in range(1, 23)])
    metrics = cb_metrics(22)
    metrics.loc[metrics["metric_id"] == "interceptions", "percentile"] += 1e-6
    with pytest.raises(ValueError, match="metric interceptions in group CB"):
        score.reconcile(score.metric_percentiles(players, metrics))


def test_order_is_score_then_minutes_then_id() -> None:
    values = pd.Series({3: 50.0, 1: 50.0, 2: 50.0, 4: 60.0, 5: np.nan})
    minutes = pd.Series({1: 900, 2: 1000, 3: 900, 4: 450, 5: 2000})
    assert score.order(values, minutes) == [4, 2, 1, 3]


# --- who is eligible and what happened after --------------------------------------------------------------------


def test_minutes_are_summed_over_clubs_and_the_club_is_the_longest_spell() -> None:
    season = pd.DataFrame(
        {"player_id": [1, 1, 1], "team_id": [9, 7, 3], "minutes": [100.0, 200.0, 200.0], "position_group": "ST"}
    )
    table = score.player_table(season)
    assert table.loc[1, "minutes"] == 500
    assert table.loc[1, "team_id"] == 3  # tied on 200 minutes with 7: the lower id


def test_449_minutes_is_out_and_450_is_in() -> None:
    players = players_frame([(1, 449, "ST"), (2, 450, "ST")])
    assert list(score.eligible(players, 450).index) == [2]
    after = pd.DataFrame({"player_id": [1, 2], "minutes": [449.0, 450.0]})
    out = score.outcome(players, players.index, after, counts_frame([]), 67)
    assert out["barely_played"].tolist() == [True, False]
    assert out["peer"].tolist() == [False, True]
    assert out["hit"].tolist() == [False, False]  # player 2 is alone: percentile 50


def test_a_percentile_of_exactly_67_is_a_hit() -> None:
    # 50 peers, player i has VAEP i: player 34 has 33 below and ties itself, (33 + 0.5) / 50 = 67 exactly.
    players = players_frame([(i, 900, "ST") for i in range(1, 51)])
    after = pd.DataFrame({"player_id": players.index, "minutes": 900.0})
    counts = counts_frame([(i, "vaep", float(i)) for i in range(1, 51)])
    out = score.outcome(players, players.index, after, counts, 67)
    assert out.loc[34, "percentile"] == pytest.approx(67)
    assert bool(out.loc[34, "hit"]) and not bool(out.loc[33, "hit"])
    assert int(out["hit"].sum()) == 17


def test_no_vaep_row_means_zero_and_shots_can_be_taken_out() -> None:
    minutes = pd.Series({1: 900.0, 2: 450.0})
    counts = counts_frame([(1, "vaep", 5.0), (1, "vaep_shot", 2.0)])
    assert score.vaep_per90(minutes, counts).tolist() == [0.5, 0.0]
    assert score.vaep_per90(minutes, counts, without_shots=True).tolist() == [0.3, 0.0]


# Two by two over a 120 x 80 pitch, so each corner is worth something else.
GRID = {"l": 2, "w": 2, "pitch": {"length": 120.0, "width": 80.0}, "values": [[1.0, 2.0], [3.0, 4.0]]}


def events_frame(rows: list[tuple[int, str, str | None, float | None, float | None]]) -> pd.DataFrame:
    frame = pd.DataFrame(rows, columns=["player_id", "type", "outcome", "x", "y"])
    return frame.astype({"outcome": "string", "x": float, "y": float})


@pytest.mark.parametrize(
    "kind, outcome, stopped",
    [
        ("Duel", "Won", 4.0),
        ("Duel", "Success In Play", 4.0),
        ("Duel", "Success Out", 4.0),
        ("Interception", "Won", 4.0),
        ("Interception", "Success In Play", 4.0),
        ("Interception", "Success Out", 4.0),
        ("Block", None, 4.0),
        ("Clearance", None, 4.0),
        ("Ball Recovery", None, 4.0),
        ("Dribbled Past", None, -4.0),
        ("Duel", "Lost In Play", 0.0),  # a lost tackle
        ("Duel", None, 0.0),  # an aerial duel has no outcome
        ("Interception", "Lost Out", 0.0),
        ("Pressure", None, 0.0),
        ("Pass", "Complete", 0.0),
    ],
)
def test_each_action_that_stops_danger(kind: str, outcome: str | None, stopped: float) -> None:
    # Deep in the player's own half is high up the pitch for the opponent: the cell worth 4.
    danger = score.danger_stopped(events_frame([(1, kind, outcome, 10.0, 10.0)]), GRID)
    assert danger.reindex([1], fill_value=0.0)[1] == stopped


@pytest.mark.parametrize("x, y, seen", [(10, 10, 4.0), (110, 70, 1.0), (10, 70, 2.0), (110, 10, 3.0), (0, 0, 4.0)])
def test_the_spot_is_read_as_the_opponent_sees_it(x: float, y: float, seen: float) -> None:
    # (0, 0) flips to (120, 80), off the last cell: it takes the edge cell.
    assert score.danger_stopped(events_frame([(1, "Block", None, x, y)]), GRID)[1] == seen


def test_danger_stopped_adds_to_vaep_per_90() -> None:
    events = events_frame(
        [
            (1, "Block", None, 10, 10),
            (1, "Clearance", None, 110, 70),
            (1, "Dribbled Past", None, 10, 70),
            (2, "Pass", "Complete", 10, 10),
            (3, "Block", None, None, None),
        ]
    )
    danger = score.danger_stopped(events, GRID)
    assert danger.to_dict() == {1: 3.0}  # 4 + 1 - 2; player 3's block has no position
    minutes = pd.Series({1: 900.0, 2: 900.0, 3: 0.0})
    counts = counts_frame([(1, "vaep", 2.0), (2, "vaep", 2.0)])
    values = score.vaep_per90(minutes, counts, danger=danger)
    assert values[[1, 2]].tolist() == [0.5, 0.2]  # player 2 did no defending and keeps the VAEP figure
    assert np.isnan(values[3])


def test_goals_plus_assists_counts_penalties() -> None:
    shots = pd.DataFrame(
        {"player_id": [1, 1, 1, 2], "is_goal": [True, True, False, False], "is_penalty": [False, True, False, True]}
    )
    counts = counts_frame([(1, "assists", 3.0), (2, "assists", 1.0)])
    assert score.goals_assists(shots, counts, pd.Index([1, 2, 3])).tolist() == [5.0, 1.0, 0.0]


def test_names_match_without_accents_and_need_both_parts() -> None:
    players = pd.DataFrame(
        {
            "player_id": [1, 2, 3],
            "name": ["N\u2019Golo Kante", "Some Body", "Jamie Other"],
            "nickname": [None, "Riyad Mahrez", None],
        }
    )
    assert score.match_name(players, "N'Golo", "Kant\u00e9") == [1]
    assert score.match_name(players, "Riyad", "Mahrez") == [2]
    assert score.match_name(players, "Jamie", "Vardy") == []


def test_the_combined_list_takes_turns() -> None:
    assert score.take_turns([1, 2, 3], [4, 5, 6]) == [1, 4, 2, 5, 3, 6]
    # 4 heads the second list and is second on the first: named once, at its first turn.
    assert score.take_turns([1, 4, 3], [4, 5, 6]) == [1, 4, 5, 3, 6]
    assert score.take_turns([1, 2], [2, 1]) == [1, 2]  # fewer than five names between the two
    assert score.take_turns([1], [2, 3, 4]) == [1, 2, 3, 4]  # a short list leaves the turns to the other


# --- random picks -----------------------------------------------------------------------------------------------


def test_random_odds_match_every_possible_draw() -> None:
    # Group A: 2 of 4, hits are a and b. Group B: 1 of 3, the hit is x. 6 x 3 = 18 equally likely draws.
    draws = [
        len({"a", "b"} & set(first)) + (second == "x")
        for first in itertools.combinations("abcd", 2)
        for second in "xyz"
    ]
    pmf = chance.hit_distribution([(4, 2, 2), (3, 1, 1)])
    assert pmf == pytest.approx([draws.count(k) / 18 for k in range(4)])
    assert chance.at_least(pmf, 2) == pytest.approx(sum(d >= 2 for d in draws) / 18)


def test_the_numbers_stated_in_the_protocol() -> None:
    # Section 3: eligible players and peers per outfield group; a top-third hit among distinct peers.
    eligible, peers = [59, 56, 64, 75, 39], [53, 42, 53, 62, 34]
    hits = [int((score.percentiles(range(n)) >= 67).sum()) for n in peers]
    assert hits == [17, 14, 17, 20, 11]
    pmf = chance.hit_distribution([(n, k, 5) for n, k in zip(eligible, hits)])
    assert chance.expected_hits(pmf) == pytest.approx(6.8, abs=0.05)
    assert chance.central_range(pmf) == (3, 11)
    assert round(chance.at_least(pmf, 11), 3) == 0.044
    assert round(chance.at_least(pmf, 10), 3) == 0.102
    assert chance.hits_needed(pmf, 0.05) == 11


# --- intervals, verdict and labels -------------------------------------------------------------------------------


def test_identical_rules_differ_by_exactly_zero_and_the_seed_fixes_the_interval() -> None:
    y = np.array([1, 0, 1, 1, 0, 0, 1, 0], dtype=float)
    picked = np.array([1, 1, 0, 1, 0, 1, 0, 0], dtype=float)
    clubs = np.array([1, 1, 2, 2, 3, 3, 4, 4])
    point, draws = score.rate_draws(y, {"a": picked, "b": picked}, clubs, 500, 20160101)
    assert point["a"]["rate"] == 0.5  # picks are rows 1, 2, 4 and 6; rows 1 and 4 are hits
    d = paired_difference(draws, point, "a", "b", "rate")
    assert (d["estimate"], d["lo"], d["hi"]) == (0.0, 0.0, 0.0)
    _, again = score.rate_draws(y, {"a": picked}, clubs, 500, 20160101)
    assert percentile_interval(again["a"]["rate"]) == percentile_interval(draws["a"]["rate"])


CLEAR = {"goals_assists": (0.1, 0.5), "most_minutes": (0.1, 0.5)}


@pytest.mark.parametrize(
    "hits, ga, mm, p, found, missed, passes, headline",
    [
        (12, 6, 6, 0.01, [1, 2, 3], [], True, "yes"),
        (12, 6, 6, 0.01, [1, 2], [3], True, "partly"),
        (12, 6, 6, 0.01, [1], [2, 3], True, "partly"),
        (12, 6, 6, 0.01, [], [1, 2, 3], True, "not_these_three"),
        (10, 6, 6, 0.102, [1, 2, 3], [], False, "no"),  # random does as well too often
        (12, 12, 6, 0.01, [1, 2, 3], [], False, "no"),  # a tie with goals plus assists is not a win
        (12, 6, 12, 0.01, [1, 2, 3], [], False, "no"),  # nor with most minutes
    ],
)
def test_the_verdict_tables(
    hits: int, ga: int, mm: int, p: float, found: list[int], missed: list[int], passes: bool, headline: str
) -> None:
    v = score.verdict(hits, {"goals_assists": ga, "most_minutes": mm}, p, 11, found, missed, CLEAR)
    assert (v["passes"], v["headline"]) == (passes, headline)
    assert v["beats_goals_assists"] == (hits > ga) and v["beats_most_minutes"] == (hits > mm)


def test_ahead_but_not_proven() -> None:
    spans = {"goals_assists": (0.0, 0.4), "most_minutes": (0.04, 0.4)}
    v = score.verdict(12, {"goals_assists": 8, "most_minutes": 8}, 0.01, 11, [1], [], spans)
    assert v["ahead_not_proven"] == ["goals_assists"]


@pytest.mark.parametrize(
    "found, hit, expected",
    [
        (True, True, "found_held_up"),
        (True, False, "found_not_held_up"),
        (False, True, "missed"),
        (False, False, "not_found_not_contradicted"),
    ],
)
def test_the_two_way_table(found: bool, hit: bool, expected: str) -> None:
    assert score.label(found, hit) == expected


# --- similarity, the cases of apps/api/src/similarity/similarity.math.test.ts -------------------------------------

T = [2, 1, 0]
HALF = [2, 0, 1]


def test_cosine_by_hand() -> None:
    ones = [1, 1, 1]
    assert similar.cosine(T, [4, 2, 0], ones) == pytest.approx(1)
    assert similar.cosine(T, HALF, ones) == pytest.approx(4 / 5)
    assert similar.cosine(T, [-2, -1, 0], ones) == pytest.approx(-1)
    assert similar.cosine(T, HALF, [2, 1, 1]) == pytest.approx(16 / 17)
    assert similar.cosine([0, 0, 0], T, ones) == 0
    with pytest.raises(ValueError, match="widths differ"):
        similar.cosine([1, 2], [1, 2, 3], ones)
    assert (similar.round_score(0.123456), similar.round_score(1), similar.round_score(0.0005)) == (0.123, 1, 0.001)


def test_shared_strengths_and_biggest_difference() -> None:
    dims = ["np_goals", "xa", "fouls_won", "pressures"]
    e = similar.explain(dims, [2.0, 1.2, 0.6, 3.0], [1.5, 2.5, 0.4, -1.0])
    assert [s["metric_id"] for s in e["shared_strengths"]] == ["np_goals", "xa"]
    assert e["biggest_difference"] == {"metric_id": "pressures", "z_target": 3.0, "z_other": -1.0, "higher": "target"}
    capped = similar.explain(dims, [2, 2, 2, 2], [1, 3, 2.5, 0.9])
    assert [s["metric_id"] for s in capped["shared_strengths"]] == ["xa", "fouls_won", "np_goals"]
    flat = similar.explain(dims, [0.5, 0.5, 0, 0], [0.5, 0.5, 0, 0])
    assert flat == {"shared_strengths": [], "biggest_difference": None}
    assert similar.explain(["xa"], [0], [2])["biggest_difference"]["higher"] == "other"


def test_neighbours_use_the_whitened_vector_or_else_weigh_the_key_metrics() -> None:
    def row(i: int, z: list[float], zw: list[float] | None, name: str = "p") -> dict:
        return {"player_id": i, "name": name, "z": z, "zw": zw}

    dims = ["xa", "fouls_won", "np_goals"]
    target = row(1, [2, 1, 0], None)
    others = [target, row(2, [2, 0, 1], None, "Z"), row(3, [2, 0, 1], None, "\u00c1")]
    # xa is key: weights (1.5, 1, 1). a' = (3, 1, 0), b' = (3, 0, 1): 9 / 10. A tie goes by name, then id.
    method, near = similar.neighbours(target, others, dims, ["xa"])
    assert method == "weighted_cosine"
    assert [(n["player_id"], n["score"]) for n in near] == [(3, 0.9), (2, 0.9)]

    target = row(1, [2, 1, 0], [1, 0, 0])
    others = [row(2, [2, 0, 1], [0, 1, 0]), row(3, [0, 0, 1], [1, 1, 0]), row(4, [2, 1, 0], None)]
    method, near = similar.neighbours(target, others, dims, ["xa"])
    assert method == "noise_whitened_cosine"  # flat weights; a row with no whitened vector is left out
    assert [(n["player_id"], n["score"]) for n in near] == [(3, 0.707), (2, 0.0)]


# --- an invented league -------------------------------------------------------------------------------------------

NAMED = {("DM_CM", 21): "N'Golo Kant\u00e9", ("AM_W", 19): "Riyad Mahrez", ("ST", 0): "Jamie Vardy"}
SIZE = 22
SUPPORT = sorted({m for pair in rules.RATES.values() for m in pair})
LEAGUE_GRID = {**GRID, "values": [[0.0, 0.0], [0.0, 1000.0]]}


def invented_league() -> StudyData:
    """22 players a group, player i worth i on every key metric before and in VAEP after.

    Players 0 to 4 of a group also block one attack after the freeze, worth 1000 each.

    Minutes before fall as i rises (1800 to 1610), except players 20 and 21 on 450 and 460, so "most minutes" picks
    the worst five and "goals plus assists" does too. Everyone plays 900 minutes after but centre-back 21, on 449.
    """
    frames: dict[str, list] = {k: [] for k in ("season", "metric", "before", "shots", "players", "after", "counts")}
    after_shots, vectors, events = [], [], []
    dims = {g: list(m) for g, m in rules.KEY_METRICS.items()}
    for g, group in enumerate(rules.GROUPS):
        for i in range(SIZE):
            pid = (g + 1) * 100 + i
            minutes = 450.0 + 10 * (i - 20) if i >= 20 else 1800.0 - 10 * i
            frames["season"].append((pid, i % 10 + 1, minutes, group))
            frames["players"].append((pid, NAMED.get((group, i), f"Invented {pid}"), None))
            for metric in rules.KEY_METRICS[group]:
                below = i  # values are i + 1, all different
                percentile = (below + 0.5) / SIZE * 100
                frames["metric"].append((pid, metric, float(i + 1), float(i + 1), percentile))
            frames["before"].append((pid, "vaep", float(i)))
            frames["shots"] += [(pid, True)] * (SIZE - 1 - i)
            frames["after"].append((pid, 449.0 if (group, i) == ("CB", 21) else 900.0))
            frames["counts"] += [(pid, "vaep", 10.0 * i), (pid, "assists", 1.0), (pid, "gk_goals_prevented", float(i))]
            frames["counts"] += [(pid, m, 100.0 if m in ("passes_attempted", "tackles") else 80.0) for m in SUPPORT]
            after_shots.append((pid, True))
            events.append((pid, "Block" if i < 5 else "Pass", None, 10.0, 10.0))
            z = [float(i - 10) / 5, *[1.0] * (len(dims[group]) - 1)]
            vectors.append({"player_id": pid, "position_group": group, "z": z, "zw": None if group == "GK" else z})
    return StudyData(
        season=pd.DataFrame(frames["season"], columns=["player_id", "team_id", "minutes", "position_group"]),
        season_metric=pd.DataFrame(
            frames["metric"], columns=["player_id", "metric_id", "total", "per90", "percentile"]
        ).assign(total=lambda d: np.where(d["metric_id"].isin(rules.RATES), d["per90"], d["total"])),
        before_counts=counts_frame(frames["before"]),
        before_shots=pd.DataFrame(frames["shots"], columns=["player_id", "is_goal"]),
        vectors=vectors,
        players=pd.DataFrame(frames["players"], columns=["player_id", "name", "nickname"]),
        dims=dims,
        key_dims=dims,
        after_minutes=pd.DataFrame(frames["after"], columns=["player_id", "minutes"]),
        after_counts=counts_frame(frames["counts"]),
        after_shots=pd.DataFrame(after_shots, columns=["player_id", "is_goal"]),
        after_events=events_frame(events),
        xt_grid=LEAGUE_GRID,
    )


POOLS = {g: (SIZE, 20, 21 if g == "CB" else SIZE) for g in rules.GROUPS}


@pytest.fixture(scope="module")
def results() -> dict:
    return run_study(invented_league(), n_boot=200, expected_pools=POOLS)[0]


def rate(results: dict, rule: str, check: str = "main", view: str = "vaep") -> dict:
    return next(r for r in results["rates"] if (r["rule"], r["check"], r["view"]) == (rule, check, view))


def test_the_league_scores_as_worked_out(results: dict) -> None:
    # A hit among 22 peers needs (i + 0.5) / 22 >= 0.67, so i >= 15: every pick of players 17 to 21 is one, except
    # centre-back 21, who barely played. 24 of 25. Both baselines pick players 0 to 4: none.
    ours = rate(results, "scoutlens")
    assert (ours["picks"], ours["hits"], ours["rate"]) == (25, 24, 0.96)
    assert (ours["minus_goals_assists"], ours["minus_most_minutes"]) == (0.96, 0.96)
    assert rate(results, "goals_assists")["hits"] == rate(results, "most_minutes")["hits"] == 0
    assert rate(results, "goals_assists")["minus_most_minutes"] is None
    random = rate(results, "random")
    # 7 hits among each group of 22: 5 x (4 x 7 / 22 + 7 / 22) on 5 picks each.
    assert random["picks"] == 25 and random["hits"] == pytest.approx(25 * 7 / 22, abs=1e-6)
    assert random["random_p"] is None
    without = rate(results, "scoutlens", "without_barely_played")
    assert (without["picks"], without["hits"]) == (24, 24)
    assert rate(results, "scoutlens", "top_3")["picks"] == 15
    assert len(results["rates"]) == 6 * 3 * 6

    v = results["verdict"]
    assert (v["passes"], v["headline"]) == (True, "partly")
    assert v["found"] == [421, 519] and v["missed"] == [600]
    assert results["whole_ranking"]["n"] == 5 * SIZE - 1 and "r" in results["whole_ranking"]["no_shots"]
    cb = next(g for g in results["groups"] if g["position_group"] == "CB")
    assert cb == {"position_group": "CB", "eligible": 22, "peers": 21, "hits_among_peers": 7}
    assert results["scored_against"] == {}


def test_the_combined_shortlist_in_the_league(results: dict) -> None:
    # ScoutLens ranks 21, 20, 19, ... and goals plus assists 0, 1, 2, ...: taking turns gives 21, 0, 20, 1, 19.
    strikers = [p for p in results["picks"] if (p["rule"], p["position_group"]) == ("combined", "ST")]
    assert [(p["rank"], p["player_id"], p["score"]) for p in strikers] == [
        (1, 621, None),
        (2, 600, None),
        (3, 620, None),
        (4, 601, None),
        (5, 619, None),
    ]
    assert "GK" not in {p["position_group"] for p in results["picks"] if p["rule"] == "combined"}
    # Three of five are hits in each group, and two at centre-back, where player 21 barely played.
    combined = rate(results, "combined")
    assert (combined["picks"], combined["hits"]) == (25, 14)
    assert combined["random_p"] is not None and combined["lo"] <= combined["rate"] <= combined["hi"]
    assert combined["minus_goals_assists"] is None
    # The top-3 check stops at 21, 0 and 20.
    assert (rate(results, "combined", "top_3")["picks"], rate(results, "combined", "top_3")["hits"]) == (15, 9)
    # Centre-back 21 heads ScoutLens's list, so the combined list holds that pick and drops it too.
    assert rate(results, "combined", "without_barely_played")["picks"] == 24
    for player in results["players"]:
        assert "combined" not in player["also_picked_by"]


def test_the_view_with_danger_stopped_in_the_league(results: dict) -> None:
    # The blocks put players 0 to 4 on top, so goals plus assists' picks are all hits and ScoutLens keeps two a
    # group: players 20 and 21, or 20 and 19 at centre-back.
    for rule, hits in (("goals_assists", 25), ("most_minutes", 25), ("scoutlens", 10)):
        assert rate(results, rule, view="vaep_danger_stopped")["hits"] == hits
    for check in rules.CHECKS:
        for rule in (*rules.RULES, "combined"):
            row = rate(results, rule, check, "vaep_danger_stopped")
            assert row["lo"] <= row["rate"] <= row["hi"]
            assert (row["random_p"] is None) == (rule == "random")
    stopper = next(p for p in results["picks"] if p["player_id"] == 600)
    assert (stopper["vaep_danger90"], stopper["percentile_danger"] > 67, stopper["hit_danger"]) == (100.0, True, True)
    keeper = results["picks"][0]
    assert (keeper["vaep_danger90"], keeper["hit_danger"]) == (None, None)
    kante = next(p for p in results["players"] if p["key"] == "kante")
    # No defending: the same figure as plain VAEP, ranked against players who had some.
    assert kante["after"]["vaep_danger90"] == kante["after"]["vaep90"]
    assert kante["after"]["percentile_danger"] < kante["after"]["percentile"] and kante["after"]["hit_danger"]


DANGER_KEYS = ("vaep_danger90", "percentile_danger", "hit_danger")


def test_the_additions_change_nothing_that_was_there(results: dict) -> None:
    plain = run_study(invented_league(), n_boot=200, expected_pools=POOLS, additions=False)[0]

    def before(row: dict) -> dict:
        return {k: v for k, v in row.items() if k not in DANGER_KEYS}

    assert plain["verdict"] == results["verdict"]
    assert plain["whole_ranking"] == results["whole_ranking"] and plain["groups"] == results["groups"]
    assert plain["rates"] == [
        r for r in results["rates"] if r["rule"] != "combined" and r["view"] != "vaep_danger_stopped"
    ]
    assert plain["picks"] == [before(p) for p in results["picks"] if p["rule"] != "combined"]
    assert plain["players"] == [{**p, "after": before(p["after"])} for p in results["players"]]
    assert plain["case_study_id"] != results["case_study_id"]


def test_picks_and_keepers(results: dict) -> None:
    ours = [p for p in results["picks"] if p["rule"] == "scoutlens"]
    assert len(ours) == 30 and len(results["picks"]) == 30 + 4 * 25
    assert [p["player_id"] for p in ours if p["position_group"] == "ST"] == [621, 620, 619, 618, 617]
    keeper = ours[0]
    assert keeper["position_group"] == "GK" and keeper["counted"] is False
    assert keeper["hit"] is None and keeper["vaep90"] is None
    assert keeper["gk_goals_prevented90"] == 2.1  # 21 goals in 900 minutes
    barely = next(p for p in ours if p["player_id"] == 221)
    assert barely["barely_played"] and barely["hit"] is False and barely["percentile"] is None


def test_the_three_players(results: dict) -> None:
    by_key = {p["key"]: p for p in results["players"]}
    kante = by_key["kante"]
    assert (kante["rank"], kante["pool_size"], kante["found"], kante["in_top_3"]) == (1, SIZE, True, True)
    assert kante["label"] == "found_held_up" and kante["also_picked_by"] == ["first_half_vaep"]
    assert len(kante["similar"]) == 5 and kante["similar_method"] == "noise_whitened_cosine"
    assert kante["after"]["goals"] == 1 and kante["after"]["assists"] == 1
    values = {m["metric_id"]: m["value"] for m in kante["after"]["key_metrics"]}
    assert values["pass_completion_pct"] == 80 and values["tackles_won"] == 8  # 80 in 900 minutes
    vardy = by_key["vardy"]
    assert (vardy["rank"], vardy["found"], vardy["label"]) == (SIZE, False, "not_found_not_contradicted")
    assert vardy["also_picked_by"] == ["goals_assists", "most_minutes"]


def test_the_id_is_the_same_every_run(results: dict) -> None:
    again = run_study(invented_league(), n_boot=200, expected_pools=POOLS)[0]
    assert again["case_study_id"] == results["case_study_id"]
    assert again == results
    json.dumps(results, allow_nan=False)


def test_other_pool_sizes_stop_the_run() -> None:
    with pytest.raises(ValueError, match="pool sizes differ"):
        run_study(invented_league(), n_boot=10, expected_pools=rules.EXPECTED_POOLS)


def test_two_players_of_one_name_stop_the_run() -> None:
    data = invented_league()
    data.players.loc[data.players["player_id"] == 100, "name"] = "Jamie Vardy"
    with pytest.raises(ValueError, match="key vardy, found 2"):
        run_study(data, n_boot=10)


# --- the command, end to end on invented databases ---------------------------------------------------------------


def write_databases(data: StudyData, root: Path) -> tuple[Path, Path]:
    duckdb = pytest.importorskip("duckdb")
    frozen, build = root / "frozen", root / "build"
    (frozen / "build" / "parquet").mkdir(parents=True)
    build.mkdir()
    for name, dims in (("vector_dims.json", data.dims), ("vector_key_dims.json", data.key_dims)):
        (frozen / "build" / "parquet" / name).write_text(json.dumps(dims), encoding="utf-8")

    def create(path: Path, match_id: int, date: str, tables: dict[str, pd.DataFrame]) -> None:
        con = duckdb.connect(str(path))
        con.execute("CREATE TABLE matches (match_id INT, comp_season TEXT, match_date DATE)")
        con.execute("INSERT INTO matches VALUES (?, '2_27', ?)", [match_id, date])
        for table, frame in tables.items():
            con.register("frame", frame)
            con.execute(f"CREATE TABLE {table} AS SELECT * FROM frame")
            con.unregister("frame")
        con.close()

    season = {"comp_season": "2_27"}
    vectors = pd.DataFrame(data.vectors).assign(**season)
    create(
        frozen / "build" / "scoutlens.duckdb",
        1,
        "2015-12-01",
        {
            "player_season": data.season.assign(**season),
            "player_season_metric": data.season_metric.assign(**season),
            "player_match_metric": data.before_counts.assign(match_id=1, **season),
            "shots": data.before_shots.assign(match_id=1),
            "player_vector": vectors,
            "players": data.players.astype({"nickname": "string"}),
        },
    )
    create(
        build / "scoutlens.duckdb",
        2,
        "2016-01-02",
        {
            "player_match": data.after_minutes.assign(match_id=2),
            "player_match_metric": data.after_counts.assign(match_id=2, **season),
            "shots": data.after_shots.assign(match_id=2),
            "events": data.after_events.assign(match_id=2, idx=range(len(data.after_events))),
        },
    )
    return frozen, build


def test_the_command_and_its_blind_check(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], results: dict
) -> None:
    data = invented_league()
    frozen, build = write_databases(data, tmp_path)
    grid = tmp_path / "xt_grid.json"
    grid.write_text(json.dumps(data.xt_grid), encoding="utf-8")
    monkeypatch.setattr(cli, "XT_GRID", grid)
    monkeypatch.setattr(rules, "EXPECTED_POOLS", POOLS)
    monkeypatch.setattr(rules, "N_BOOT", 200)
    out = tmp_path / "out" / "case-study.json"
    args = ["--frozen", str(frozen), "--build", str(build), "--out", str(out)]

    before = sorted(tmp_path.rglob("*"))
    cli.main([*args, "--check"])
    shown = capsys.readouterr().out
    assert "named players matched: 3 of 3" in shown
    assert sorted(tmp_path.rglob("*")) == before and not out.exists()
    for name in data.players["name"]:
        assert name not in shown
    for word in ("Kant", "Mahrez", "Vardy", "Verdict", "hits", "rank "):
        assert word not in shown

    cli.main(args)
    shown = capsys.readouterr().out
    assert "Verdict: Partly." in shown and "Jamie Vardy" in shown and "Sensitivity check: top 3 picks" in shown
    written = json.loads(out.read_text(encoding="utf-8"))
    assert written["case_study_id"] == results["case_study_id"]
