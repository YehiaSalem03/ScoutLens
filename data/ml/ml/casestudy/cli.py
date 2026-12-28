"""Scores the case study.

    python -m ml case-study --frozen ../frozen --build ../build --out ../build/case-study.json
    python -m ml case-study --frozen ../frozen --build ../build --check

Design position: every database is opened read-only. The frozen build supplies everything a pick is made from; the
normal build supplies only matches on or after the freeze date. The rules are constants (rules.py), so there is no
option that changes a result. --check runs everything and shows sizes only.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from ml.casestudy import report, rules
from ml.casestudy.study import StudyData, run_study

# The threat map the pipeline applies, committed by `python -m ml.xt.run`.
XT_GRID = Path(__file__).resolve().parents[2] / "exports" / "xt" / "xt_grid.json"


def load(frozen: Path, build: Path) -> StudyData:
    """`frozen` is data/frozen (holds build/), `build` is data/build."""
    import duckdb

    season_of = [rules.COMP_SEASON]
    con = duckdb.connect(str(frozen / "build" / "scoutlens.duckdb"), read_only=True)
    try:
        late = con.execute(
            "SELECT count(*) FROM matches WHERE comp_season = ? AND match_date >= CAST(? AS DATE)",
            [rules.COMP_SEASON, rules.FREEZE_DATE],
        ).fetchone()
        if late and late[0]:
            raise ValueError(f"the frozen build holds {late[0]} match(es) on or after the freeze date")
        season = con.execute(
            "SELECT player_id, team_id, minutes, position_group FROM player_season WHERE comp_season = ? "
            "ORDER BY player_id, team_id",
            season_of,
        ).df()
        season_metric = con.execute(
            "SELECT player_id, metric_id, total, per90, percentile FROM player_season_metric WHERE comp_season = ? "
            "ORDER BY player_id, metric_id",
            season_of,
        ).df()
        before_counts = con.execute(
            "SELECT player_id, metric_id, total FROM player_match_metric WHERE comp_season = ? "
            "ORDER BY player_id, match_id, metric_id",
            season_of,
        ).df()
        before_shots = con.execute(
            "SELECT s.player_id, s.is_goal FROM shots s JOIN matches m ON m.match_id = s.match_id "
            "WHERE m.comp_season = ?",
            season_of,
        ).df()
        vectors: list[dict[str, Any]] = [
            {"player_id": int(p), "position_group": g, "z": list(z), "zw": None if zw is None else list(zw)}
            for p, g, z, zw in con.execute(
                "SELECT player_id, position_group, z, zw FROM player_vector WHERE comp_season = ? ORDER BY player_id",
                season_of,
            ).fetchall()
        ]
        players = con.execute("SELECT player_id, name, nickname FROM players").df()
    finally:
        con.close()

    parquet = frozen / "build" / "parquet"
    dims = json.loads((parquet / "vector_dims.json").read_text(encoding="utf-8"))
    key_dims = json.loads((parquet / "vector_key_dims.json").read_text(encoding="utf-8"))

    after = [rules.COMP_SEASON, rules.FREEZE_DATE]
    where = "m.comp_season = ? AND m.match_date >= CAST(? AS DATE)"
    con = duckdb.connect(str(build / "scoutlens.duckdb"), read_only=True)
    try:
        after_minutes = con.execute(
            "SELECT pm.player_id, pm.minutes FROM player_match pm JOIN matches m ON m.match_id = pm.match_id "
            f"WHERE {where} AND pm.minutes > 0 ORDER BY pm.player_id, pm.match_id",
            after,
        ).df()
        after_counts = con.execute(
            "SELECT x.player_id, x.metric_id, x.total FROM player_match_metric x "
            f"JOIN matches m ON m.match_id = x.match_id WHERE {where} ORDER BY x.player_id, x.match_id, x.metric_id",
            after,
        ).df()
        after_shots = con.execute(
            f"SELECT s.player_id, s.is_goal FROM shots s JOIN matches m ON m.match_id = s.match_id WHERE {where}",
            after,
        ).df()
        # Only the actions the danger stopped measure reads.
        kinds = [*rules.STOPS, rules.BEATEN]
        after_events = con.execute(
            "SELECT e.player_id, e.type, e.outcome, e.x, e.y FROM events e JOIN matches m ON m.match_id = e.match_id "
            f"WHERE {where} AND e.player_id IS NOT NULL AND e.type IN ({', '.join('?' for _ in kinds)}) "
            "ORDER BY e.match_id, e.idx",
            [*after, *kinds],
        ).df()
    finally:
        con.close()
    return StudyData(
        season,
        season_metric,
        before_counts,
        before_shots,
        vectors,
        players,
        dims,
        key_dims,
        after_minutes,
        after_counts,
        after_shots,
        after_events,
        json.loads(XT_GRID.read_text(encoding="utf-8")),
    )


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml case-study", description=__doc__)
    ap.add_argument("--frozen", required=True, help="the finished frozen folder (holds build/)")
    ap.add_argument("--build", required=True, help="the full-season build folder (holds scoutlens.duckdb)")
    ap.add_argument("--out", help="where to write the results JSON")
    ap.add_argument("--check", action="store_true", help="run everything, print sizes only, write nothing")
    args = ap.parse_args(argv)
    if not args.check and not args.out:
        ap.error("--out is required without --check")
    data = load(Path(args.frozen).resolve(), Path(args.build).resolve())
    results, sizes = run_study(data, n_boot=rules.N_BOOT, expected_pools=rules.EXPECTED_POOLS)
    # A redirected Windows console cannot encode every player's name otherwise.
    reconfigure = getattr(sys.stdout, "reconfigure", None)
    if reconfigure:
        reconfigure(encoding="utf-8")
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
