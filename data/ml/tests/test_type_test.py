"""The player type test on invented players and leagues (docs/type-test/PROTOCOL.md).

type_shortlist_cases.json was written by the TypeScript shortlist rule; the pipeline's tests check that it still says
what that rule says, so a pass here means the two copies agree.
"""

from __future__ import annotations

import itertools
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from ml.casestudy import chance, score
from ml.casestudy import rules as base
from ml.common.bootstrap import bootstrap_draws
from ml.typetest import cli, rule, rules, study

CASES = json.loads((Path(__file__).parent / "type_shortlist_cases.json").read_text(encoding="utf-8"))


# --- the rule ------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['group']}-{len(c['players'])}-{c['limit']}")
def test_the_rule_gives_what_the_typescript_rule_gives(case: dict) -> None:
    ours = rule.shortlist(case["players"], rules.types_of(case["group"]), case["limit"])
    theirs = case["expected"]
    assert [(p["player_id"], p["type_id"], p["place"]) for p in ours] == [
        (p["player_id"], p["type_id"], p["place"]) for p in theirs
    ]
    assert [p["score"] for p in ours] == [round(p["score"], rule.SCORE_PLACES) for p in theirs]


TWO_TYPES = [
    {"id": "first", "position": "ST", "weights": [["a", 3], ["b", 1]], "floors": [["a", 40]]},
    {"id": "second", "position": "ST", "weights": [["b", 2]], "floors": []},
]


def player(player_id: int, minutes: float = 900, **percentiles: float | None) -> dict:
    return {"player_id": player_id, "minutes": minutes, "percentiles": percentiles}


def test_weights_floors_and_missing_measures() -> None:
    assert rule.type_score({"a": 80, "b": 40}, TWO_TYPES[0]) == 70
    assert rule.type_score({"a": 80, "b": None}, TWO_TYPES[0]) == 80  # a missing rate is left out
    assert rule.type_score({"a": 39, "b": 99}, TWO_TYPES[0]) is None  # under the floor
    assert rule.type_score({"b": 99}, TWO_TYPES[0]) is None  # the floored measure is missing
    assert rule.type_score({"a": 50}, TWO_TYPES[1]) is None  # nothing to average
    assert rule.type_score({"a": 50, "b": float("nan")}, TWO_TYPES[0]) == 50


def test_ties_go_to_minutes_then_id_and_the_first_type() -> None:
    players = [player(3, a=50, b=50), player(2, a=50, b=50), player(1, 800, a=50, b=50)]
    picks = rule.shortlist(players, TWO_TYPES, 5)
    assert [(p["player_id"], p["type_id"], p["place"]) for p in picks] == [
        (2, "first", 1),
        (3, "first", 2),
        (1, "first", 3),
    ]
    assert rule.shortlist(players, TWO_TYPES, 0) == []


def test_the_best_of_each_type_comes_before_the_second_best_of_any() -> None:
    players = [player(1, a=90, b=30), player(2, a=80, b=20), player(3, a=10, b=60)]
    picks = rule.shortlist(players, TWO_TYPES, 2)
    assert [(p["player_id"], p["type_id"]) for p in picks] == [(1, "first"), (3, "second")]


# --- the odds, the resamples and the verdict ------------------------------------------------------------------------


def test_random_odds_over_two_leagues_match_every_possible_draw() -> None:
    # League x: 2 of 4 are hits, 2 drawn. League y: 1 of 3, 1 drawn.
    units = pd.DataFrame(
        {
            "comp_season": ["x"] * 4 + ["y"] * 3,
            "position_group": "ST",
            "hit": [True, True, False, False, True, False, False],
            "types": [True, False, True, False, False, True, False],
        }
    )
    groups = study.draw_groups(units, "types", "hit")
    assert groups == [(4, 2, 2), (3, 1, 1)]
    draws = [
        len({"a", "b"} & set(first)) + (second == "x")
        for first in itertools.combinations("abcd", 2)
        for second in "xyz"
    ]
    assert chance.hit_distribution(groups) == pytest.approx([draws.count(k) / 18 for k in range(4)])


def test_clubs_are_resampled_within_each_league() -> None:
    # Two leagues of three clubs, two rows a club: every resample holds six rows of each league.
    leagues = np.repeat(["x", "y"], 6)
    clubs = np.array([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6])
    in_x = (leagues == "x").astype(float)
    draws = study.stratified_draws(in_x, {"all": np.ones(12)}, clubs, leagues, 200, base.SEED)
    assert np.all(draws["all"]["rate"] == 0.5)


def test_one_league_resamples_as_the_first_case_study_does() -> None:
    y = np.array([1, 0, 1, 1, 0, 0, 1, 0], dtype=float)
    preds = {"a": np.array([1, 1, 0, 1, 0, 1, 0, 0], dtype=float)}
    clubs = np.array([3, 3, 1, 1, 4, 4, 2, 2])
    ours = study.stratified_draws(y, preds, clubs, np.repeat(["x"], 8), 300, base.SEED)
    theirs = bootstrap_draws(y, preds, clubs, 300, base.SEED, {"rate": score.rate_metric})
    np.testing.assert_array_equal(ours["a"]["rate"], theirs["a"]["rate"])


CLEAR = {"equal_average": (0.02, 0.3), "goals_assists": (0.02, 0.3)}


@pytest.mark.parametrize(
    "hits, equal, ga, p, passes",
    [
        (30, 20, 20, 0.01, True),
        (30, 20, 20, 0.05, False),  # random does as well 5% of the time: not under
        (30, 30, 20, 0.01, False),  # a tie with the equal average is not a win
        (30, 20, 30, 0.01, False),  # nor with goals plus assists
    ],
)
def test_the_three_conditions(hits: int, equal: int, ga: int, p: float, passes: bool) -> None:
    # Most minutes does better throughout, and is not a condition.
    baseline = {"equal_average": equal, "goals_assists": ga, "most_minutes": 75}
    v = study.verdict(hits, baseline, p, 25, CLEAR)
    assert v["passes"] is passes
    assert v["target_rule"] == ("by_type" if passes else "all_round")
    assert v["claim"] == (rules.PASS_CLAIM if passes else rules.FAIL_CLAIM)


def test_ahead_but_not_proven() -> None:
    baseline = {"equal_average": 20, "goals_assists": 20}
    spans = {"equal_average": (-0.01, 0.2), "goals_assists": (0.01, 0.2)}
    assert study.verdict(30, baseline, 0.01, 25, spans)["ahead_not_proven"] == ["equal_average"]
    assert study.verdict(10, baseline, 0.01, 25, spans)["ahead_not_proven"] == []


# --- invented leagues ------------------------------------------------------------------------------------------------

SIZE = 24
COUNTS = sorted(
    {m for g in base.OUTFIELD for m in [*base.KEY_METRICS[g], *rules.metrics_of(g)] if m not in rules.RATES}
)


def metrics_for(group: str) -> list[str]:
    return sorted({*base.KEY_METRICS[group], *rules.metrics_of(group)})


def invented_league(offset: int, names: dict[tuple[str, int], str] | None = None) -> tuple[study.LeagueData, list]:
    """24 players a position. Player i is worth i on every metric before and after, and in VAEP after.

    Player 0 is a specialist: the best there is at the last type of the position, and nothing else. Minutes before fall
    as i rises, so "most minutes" picks players 0 to 4, and so does "goals plus assists". Everyone plays 900 minutes
    after, except centre-back 23, on 449.
    """
    frames: dict[str, list] = {k: [] for k in ("season", "metric", "before", "shots", "players", "after", "counts")}
    for g, group in enumerate(base.OUTFIELD):
        ids = [offset + (g + 1) * 100 + i for i in range(SIZE)]
        last = rules.types_of(group)[-1]
        special = {m for m, _ in last["weights"]}
        for metric in metrics_for(group):
            values = np.arange(1.0, SIZE + 1)
            if metric in special:
                values[0] = 0.0 if metric in rules.LOWER_BETTER else 100.0
            sign = -1.0 if metric in rules.LOWER_BETTER else 1.0
            percentile = score.percentiles(sign * values)
            rate = metric in rules.RATES
            for pid, value, p in zip(ids, values, percentile):
                frames["metric"].append((pid, metric, value, np.nan if rate else value, p))
                if rate:
                    numerator, denominator, _ = rules.RATES[metric]
                    frames["counts"] += [(pid, numerator, 3 * value), (pid, denominator, 300.0)]
                else:
                    frames["counts"].append((pid, metric, value * 10))
        for i, pid in enumerate(ids):
            minutes = 1800.0 - 10 * i
            frames["season"].append((pid, offset + i % 10 + 1, minutes, group))
            frames["players"].append((pid, (names or {}).get((group, i), f"Invented {pid}"), None))
            frames["shots"] += [(pid, True)] * (SIZE - 1 - i)
            frames["after"].append((pid, 449.0 if (group, i) == ("CB", SIZE - 1) else 900.0))
            frames["counts"].append((pid, "vaep", 10.0 * i))
    counts = pd.DataFrame(frames["counts"], columns=["player_id", "metric_id", "total"])
    # Two rate metrics can share a count (tackles won): one row each, as in a build.
    counts = counts.drop_duplicates(["player_id", "metric_id"], keep="last")
    data = study.LeagueData(
        season=pd.DataFrame(frames["season"], columns=["player_id", "team_id", "minutes", "position_group"]),
        season_metric=pd.DataFrame(
            frames["metric"], columns=["player_id", "metric_id", "total", "per90", "percentile"]
        ),
        before_counts=pd.DataFrame(columns=["player_id", "metric_id", "total"]).astype({"total": float}),
        before_shots=pd.DataFrame(frames["shots"], columns=["player_id", "is_goal"]),
        after_minutes=pd.DataFrame(frames["after"], columns=["player_id", "minutes"]),
        after_counts=counts,
    )
    return data, frames["players"]


def invented() -> tuple[dict[str, study.LeagueData], pd.DataFrame]:
    leagues, players = {}, []
    for n, comp_season in enumerate(rules.LEAGUES):
        leagues[comp_season], mine = invented_league(1000 * (n + 1))
        players += mine
    return leagues, pd.DataFrame(players, columns=["player_id", "name", "nickname"])


@pytest.fixture(scope="module")
def results() -> dict:
    return study.run_study(*invented(), n_boot=100)[0]


def rate(results: dict, name: str, view: str = "vaep") -> dict:
    return next(r for r in results["rates"] if (r["rule"], r["view"]) == (name, view))


def test_the_leagues_score_as_worked_out(results: dict) -> None:
    # A hit among 24 peers needs (i + 0.5) / 24 >= 0.67, so i >= 16. The equal average picks players 19 to 23 and
    # misses only the centre-back who barely played. Types also take the specialist, who is no hit, and in the two
    # centre-back types the picks are 23, 0, 22, 21 and 20.
    equal = rate(results, "equal_average")
    assert (equal["picks"], equal["hits"]) == (75, 72)
    assert (equal["picks_played"], equal["hits_played"]) == (72, 72)
    types = rate(results, "types")
    assert (types["picks"], types["hits"]) == (75, 57)
    assert types["minus_equal_average"] == pytest.approx(-0.2)
    assert types["minus_goals_assists"] == pytest.approx(0.76)
    assert rate(results, "goals_assists")["hits"] == rate(results, "most_minutes")["hits"] == 0
    assert rate(results, "random")["picks"] == 75
    verdict = results["verdict"]
    assert (verdict["passes"], verdict["beats_goals_assists"], verdict["beats_equal_average"]) == (False, True, False)
    assert len(results["rates"]) == 2 * len(rules.RULES)
    assert len(results["pools"]) == 15 and {p["eligible"] for p in results["pools"]} == {SIZE}
    assert sum(r["hits"] for r in results["by_league"] if r["rule"] == "types") == 57
    assert sum(r["picks"] for r in results["by_type"]) == 75


def test_picks_carry_their_type_and_whether_the_job_lasted(results: dict) -> None:
    centre_backs = [
        p for p in results["picks"] if (p["rule"], p["comp_season"], p["position_group"]) == ("types", "11_27", "CB")
    ]
    # The specialist and the best of the other type tie on score; more minutes goes first.
    assert [p["player_id"] for p in centre_backs] == [1100, 1123, 1122, 1121, 1120]
    assert [p["type_id"] for p in centre_backs][:2] == ["aerial-stopper", "ball-playing-centre-back"]
    specialist, barely = centre_backs[:2]
    assert barely["barely_played"] and not barely["hit"] and not barely["lasted"]
    # The specialist is no hit on VAEP but is still top at the job.
    assert specialist["lasted"] and not specialist["hit"]
    lasting = results["lasting"]
    assert (lasting["picks"], lasting["picks_lasted"]) == (75, 72)
    assert 0 < lasting["eligible_lasted"] < lasting["eligible"] <= 3 * 5 * SIZE


def test_the_id_is_the_same_every_run(results: dict) -> None:
    again = study.run_study(*invented(), n_boot=100)[0]
    assert again == results
    json.dumps(results, allow_nan=False)


def test_a_player_in_two_leagues_is_two_units() -> None:
    leagues, players = invented()
    data = leagues["7_27"]
    for frame in (data.season, data.season_metric, data.before_shots, data.after_minutes, data.after_counts):
        frame.loc[frame["player_id"] == 3520, "player_id"] = 1520
    sizes = study.run_study(leagues, players, n_boot=10)[1]
    assert sizes["eligible"] == 3 * 5 * SIZE


def test_a_pool_under_twenty_stops_the_run() -> None:
    leagues, players = invented()
    data = leagues["12_27"]
    # As a build leaves a pool of 19 strikers: no percentile is stored for them.
    data.season_metric.loc[data.season_metric["player_id"].between(2500, 2599), "percentile"] = np.nan
    data.season = data.season[~data.season["player_id"].between(2500, 2504)]
    with pytest.raises(ValueError, match="only 19 eligible players in 12_27 ST"):
        study.run_study(leagues, players, n_boot=10)


def test_percentiles_that_disagree_with_the_build_stop_the_run() -> None:
    leagues, players = invented()
    metrics = leagues["11_27"].season_metric
    metrics.loc[metrics["metric_id"] == "dribbled_past", "percentile"] += 1
    with pytest.raises(ValueError, match="differ from the frozen build for metric dribbled_past"):
        study.run_study(leagues, players, n_boot=10)


def test_the_premier_league_illustration() -> None:
    names = {("DM_CM", 0): "N'Golo Kant\u00e9", ("AM_W", 22): "Riyad Mahrez", ("ST", 10): "Jamie Vardy"}
    data, players = invented_league(0, names)
    rows = study.illustrate(data, pd.DataFrame(players, columns=["player_id", "name", "nickname"]))
    by_key = {r["key"]: r for r in rows}
    assert by_key["kante"]["in_top_5"] and by_key["kante"]["type_id"] == "chance-creating-midfielder"
    assert by_key["mahrez"]["in_top_5"] and by_key["mahrez"]["hit"]
    assert not by_key["vardy"]["in_top_5"] and by_key["vardy"]["rank"] > 5


# --- the command, end to end on invented databases -------------------------------------------------------------------


def write_databases(leagues: dict[str, study.LeagueData], players: pd.DataFrame, root: Path) -> tuple[Path, Path]:
    duckdb = pytest.importorskip("duckdb")
    frozen, full = root / "frozen", root / "full"

    def create(folder: Path, date: str, tables: dict[str, list[pd.DataFrame]]) -> None:
        (folder / "build").mkdir(parents=True)
        con = duckdb.connect(str(folder / "build" / "scoutlens.duckdb"))
        con.execute("CREATE TABLE matches (match_id INT, comp_season TEXT, match_date DATE)")
        for n, comp_season in enumerate(leagues):
            con.execute("INSERT INTO matches VALUES (?, ?, ?)", [n, comp_season, date])
        for table, frames in tables.items():
            con.register("frame", pd.concat(frames, ignore_index=True))
            con.execute(f"CREATE TABLE {table} AS SELECT * FROM frame")
            con.unregister("frame")
        con.close()

    def each(name: str) -> list[pd.DataFrame]:
        return [getattr(d, name).assign(comp_season=c, match_id=n) for n, (c, d) in enumerate(leagues.items())]

    create(
        frozen,
        "2015-12-01",
        {
            "player_season": each("season"),
            "player_season_metric": each("season_metric"),
            # A build has the columns even with no row to hold.
            "player_match_metric": [
                pd.DataFrame(
                    {
                        "player_id": [0],
                        "metric_id": ["assists"],
                        "total": [0.0],
                        "match_id": [0],
                        "comp_season": ["11_27"],
                    }
                )
            ],
            "shots": each("before_shots"),
            "players": [players.astype({"nickname": "string"})],
        },
    )
    create(
        full,
        "2016-01-02",
        {"player_match": each("after_minutes"), "player_match_metric": each("after_counts")},
    )
    return frozen, full


def test_the_command_and_its_blind_check(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], results: dict
) -> None:
    leagues, players = invented()
    frozen, full = write_databases(leagues, players, tmp_path)
    monkeypatch.setattr(base, "N_BOOT", 100)
    out = tmp_path / "out" / "type-test.json"
    args = ["score", "--frozen", str(frozen), "--full", str(full)]

    before = sorted(tmp_path.rglob("*"))
    cli.main([*args, "--check"])
    shown = capsys.readouterr().out
    assert "eligible players: 360" in shown and "La Liga" in shown
    assert sorted(tmp_path.rglob("*")) == before
    for name in players["name"]:
        assert name not in shown
    for word in ("Verdict", "hits", "rate ", "Pass", "Fail"):
        assert word not in shown.replace("rate rows", "")

    cli.main([*args, "--out", str(out)])
    shown = capsys.readouterr().out
    assert "Verdict: Fail." in shown and rules.FAIL_CLAIM in shown and "Invented 1123" in shown
    written = json.loads(out.read_text(encoding="utf-8"))
    assert written["type_test_id"] == results["type_test_id"]


def test_the_command_refuses_a_frozen_build_with_a_later_match(tmp_path: Path) -> None:
    duckdb = pytest.importorskip("duckdb")
    leagues, players = invented()
    frozen, full = write_databases(leagues, players, tmp_path)
    con = duckdb.connect(str(frozen / "build" / "scoutlens.duckdb"))
    con.execute("INSERT INTO matches VALUES (99, '7_27', '2016-01-01')")
    con.close()
    with pytest.raises(ValueError, match="on or after the freeze date"):
        cli.main(["score", "--frozen", str(frozen), "--full", str(full), "--check"])
