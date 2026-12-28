"""Scores the type test.

    python -m ml type-test score --frozen DIR --full DIR --out FILE
    python -m ml type-test score --frozen DIR --full DIR --check
    python -m ml type-test illustrate --frozen ../frozen --build ../build

Design position: every database is opened read-only. The frozen build supplies everything a pick is made from; the
full-season one supplies only matches on or after the freeze date. The rules are constants (rules.py), so there is no
option that changes a result. --check runs everything and shows sizes only.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path

import pandas as pd

from ml.casestudy import rules as base
from ml.typetest import report, rules, study


def load(
    frozen_db: Path, full_db: Path, comp_seasons: Sequence[str]
) -> tuple[dict[str, study.LeagueData], pd.DataFrame]:
    """(the leagues, the players table of the frozen build)."""
    import duckdb

    leagues: dict[str, study.LeagueData] = {}
    before = duckdb.connect(str(frozen_db), read_only=True)
    after = duckdb.connect(str(full_db), read_only=True)
    try:
        for comp_season in comp_seasons:
            one = [comp_season]
            found = before.execute(
                "SELECT count(*), count(*) FILTER (WHERE match_date >= CAST(? AS DATE)) FROM matches "
                "WHERE comp_season = ?",
                [base.FREEZE_DATE, comp_season],
            ).fetchone()
            if not found or not found[0]:
                raise ValueError(f"the frozen build holds no match of {comp_season}")
            if found[1]:
                raise ValueError(f"the frozen build holds {found[1]} match(es) on or after the freeze date")
            since = [comp_season, base.FREEZE_DATE]
            where = "m.comp_season = ? AND m.match_date >= CAST(? AS DATE)"
            leagues[comp_season] = study.LeagueData(
                season=before.execute(
                    "SELECT player_id, team_id, minutes, position_group FROM player_season WHERE comp_season = ? "
                    "ORDER BY player_id, team_id",
                    one,
                ).df(),
                season_metric=before.execute(
                    "SELECT player_id, metric_id, total, per90, percentile FROM player_season_metric "
                    "WHERE comp_season = ? ORDER BY player_id, metric_id",
                    one,
                ).df(),
                before_counts=before.execute(
                    "SELECT player_id, metric_id, total FROM player_match_metric WHERE comp_season = ? "
                    "ORDER BY player_id, match_id, metric_id",
                    one,
                ).df(),
                before_shots=before.execute(
                    "SELECT s.player_id, s.is_goal FROM shots s JOIN matches m ON m.match_id = s.match_id "
                    "WHERE m.comp_season = ?",
                    one,
                ).df(),
                after_minutes=after.execute(
                    "SELECT pm.player_id, pm.minutes FROM player_match pm JOIN matches m ON m.match_id = pm.match_id "
                    f"WHERE {where} AND pm.minutes > 0 ORDER BY pm.player_id, pm.match_id",
                    since,
                ).df(),
                after_counts=after.execute(
                    "SELECT x.player_id, x.metric_id, x.total FROM player_match_metric x "
                    f"JOIN matches m ON m.match_id = x.match_id WHERE {where} "
                    "ORDER BY x.player_id, x.match_id, x.metric_id",
                    since,
                ).df(),
            )
        players = before.execute("SELECT player_id, name, nickname FROM players").df()
    finally:
        before.close()
        after.close()
    return leagues, players


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml type-test", description=__doc__)
    commands = ap.add_subparsers(dest="command", required=True)
    scoring = commands.add_parser("score")
    scoring.add_argument("--frozen", required=True, help="the finished frozen folder (holds build/)")
    scoring.add_argument("--full", required=True, help="the full-season folder of the test leagues (holds build/)")
    scoring.add_argument("--out", help="where to write the results JSON")
    scoring.add_argument("--check", action="store_true", help="run everything, print sizes only, write nothing")
    shown = commands.add_parser("illustrate")
    shown.add_argument("--frozen", required=True, help="the Premier League frozen folder (holds build/)")
    shown.add_argument("--build", required=True, help="the app's full-season build folder")
    args = ap.parse_args(argv)
    if args.command == "score" and not args.check and not args.out:
        ap.error("--out is required without --check")

    # A redirected Windows console cannot encode every player's name otherwise.
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if reconfigure:
        reconfigure(encoding="utf-8")
    frozen_db = Path(args.frozen).resolve() / "build" / "scoutlens.duckdb"

    if args.command == "illustrate":
        season = rules.ILLUSTRATION_COMP_SEASON
        leagues, players = load(frozen_db, Path(args.build).resolve() / "scoutlens.duckdb", [season])
        print(report.render_illustration(study.illustrate(leagues[season], players)))
        return

    full_db = Path(args.full).resolve() / "build" / "scoutlens.duckdb"
    leagues, players = load(frozen_db, full_db, list(rules.LEAGUES))
    results, sizes = study.run_study(leagues, players, n_boot=base.N_BOOT)
    # Both are built either way, so that --check also proves they can be.
    body = json.dumps(results, indent=1, ensure_ascii=False, allow_nan=False) + "\n"
    text = report.render(results)
    if args.check:
        print(report.render_check(results, sizes))
        return
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(body, encoding="utf-8")
    print(text)
