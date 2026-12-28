"""The checks that can stop the position ratings, and the figures of reports/ratings/checks.md.

    python -m ml.midfield.checks [--db ../build/scoutlens.duckdb] [--before OLD.duckdb]

Design position: it only reads, and prints counts and rates, never a player. The weights and key metrics are read from
packages/shared through node, so they are not written down twice. Scores for half a season are worked out here, and the
full season is worked out the same way first and compared with the database, so a difference from the pipeline shows.
Exits 1 when one of the three checks fails.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from .fit import MEASURES

ML_ROOT = Path(__file__).resolve().parents[2]
REPO = ML_ROOT.parents[1]

SPLITS = 200
SEED = 20151601
HALF_MINUTES = 350
# The three checks, fixed in the plan before the real build.
MIN_GROUP = 20
MIN_SAME_GROUP = 0.80
MAX_POSSESSION_LINK = 0.30
# TUNABLES.teamView: the cuts that call a position weak or strong.
WEAK, STRONG = 33, 67

DEFEND_TYPES = (
    "Duel",
    "Interception",
    "Ball Recovery",
    "Block",
    "Clearance",
    "Pressure",
    "Foul Committed",
    "Dribbled Past",
)

SHARED_JS = """
const at = (f) => import(new URL(f, 'file:///' + process.argv[1].replaceAll('\\\\', '/') + '/').href);
const { RATINGS } = await at('ratings.ts');
const { METRICS_CATALOG } = await at('metrics-catalog.ts');
const { TUNABLES } = await at('tunables.ts');
console.log(JSON.stringify({ ratings: RATINGS, catalog: METRICS_CATALOG,
  attempts: TUNABLES.metrics.minRateAttempts.value }));
"""


def load_shared() -> dict[str, Any]:
    out = subprocess.run(
        ["node", "--input-type=module", "-e", SHARED_JS, str(REPO / "packages" / "shared" / "src")],
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return json.loads(out.stdout)


def load(db: Path) -> dict[str, pd.DataFrame]:
    import duckdb

    types = ", ".join(f"'{t}'" for t in DEFEND_TYPES)
    con = duckdb.connect(str(db), read_only=True)
    try:
        return {
            "minutes": con.execute("SELECT match_id, player_id, minutes FROM player_match WHERE minutes > 0").df(),
            "counts": con.execute(
                "SELECT match_id, player_id, metric_id, total FROM player_match_metric ORDER BY 1, 2, 3"
            ).df(),
            "actions": con.execute(
                "SELECT match_id, player_id, count(*) AS n, sum(x) AS sum_x, "
                f"count(*) FILTER (WHERE type IN ({types})) AS defending, "
                "count(*) FILTER (WHERE type = 'Shot') AS shots FROM events "
                "WHERE player_id IS NOT NULL AND x IS NOT NULL AND type <> 'Ball Receipt*' "
                "GROUP BY 1, 2 ORDER BY 1, 2"
            ).df(),
            "season": con.execute(
                "SELECT player_id, any_value(position_group) AS position_group FROM player_season GROUP BY 1"
            ).df(),
            "rating": con.execute("SELECT * FROM player_rating ORDER BY rating_group, player_id").df(),
            "style": con.execute("SELECT * FROM midfield_style ORDER BY player_id").df(),
            "strength": con.execute("SELECT team_id, position_group, weighted_percentile FROM position_strength").df(),
        }
    finally:
        con.close()


def totals(data: dict[str, pd.DataFrame], matches: set[int] | None = None) -> tuple[pd.DataFrame, pd.Series]:
    """Player x metric totals (with the style action counts) and minutes, over the given matches."""

    def keep(df: pd.DataFrame) -> pd.DataFrame:
        return df if matches is None else df[df["match_id"].isin(matches)]

    counts = keep(data["counts"]).groupby(["player_id", "metric_id"])["total"].sum().unstack(fill_value=0)
    actions = keep(data["actions"]).groupby("player_id")[["n", "sum_x", "defending", "shots"]].sum()
    minutes = keep(data["minutes"]).groupby("player_id")["minutes"].sum()
    index = minutes.index
    return counts.reindex(index, fill_value=0).join(actions.reindex(index, fill_value=0)), minutes


def style(table: pd.DataFrame) -> pd.DataFrame:
    """The four measures of midfield_style, in MEASURES order."""
    n = table["n"].where(table["n"] > 0)
    zero = pd.Series(0, index=table.index)
    count = lambda c: table[c] if c in table else zero  # noqa: E731
    create = count("key_passes") + count("passes_into_box") + table["shots"] + count("box_touches")
    completed = count("passes_completed")
    return pd.DataFrame(
        {
            "height": table["sum_x"] / n,
            "defend_share": table["defending"] / n,
            "create_share": create / n,
            "final_third_share": count("passes_into_final_third") / completed.where(completed > 0),
        }
    )[MEASURES]


def groups(values: pd.DataFrame, split: dict) -> pd.Series:
    """MID6 or MID8 by the nearer centroid, with the full season's means and spreads."""
    z = (values.to_numpy(dtype=float) - np.array(split["mean"])) / np.array(split["sd"])
    six = np.linalg.norm(z - np.array(split["centroids"]["MID6"]), axis=1)
    eight = np.linalg.norm(z - np.array(split["centroids"]["MID8"]), axis=1)
    return pd.Series(np.where(six <= eight, "MID6", "MID8"), index=values.index)


def metric_values(
    table: pd.DataFrame,
    minutes: pd.Series,
    catalog: dict[str, dict],
    attempts: dict[str, int],
    metric_id: str,
    share: float,
) -> pd.Series:
    """What a percentile ranks: the per-90, or the rate with enough attempts (`share` of the season's bar)."""
    rate = catalog[metric_id].get("rate")
    zero = pd.Series(0.0, index=table.index)
    if rate is None:
        return table.get(metric_id, zero) * 90.0 / minutes
    num = table.get(rate["numerator"], zero)
    den = table.get(rate["denominator"], zero)
    return (100.0 * num / den.where(den > 0)).where(den >= attempts.get(metric_id, 1) * share)


def percentiles(values: pd.Series) -> pd.Series:
    """(below + half the ties, the player included) / n x 100, over the values there are."""
    return (values.rank(method="average") - 0.5) / values.count() * 100.0


def rating_score(
    rating: dict,
    pool: pd.Index,
    table: pd.DataFrame,
    minutes: pd.Series,
    catalog: dict,
    attempts: dict,
    share: float,
) -> pd.DataFrame:
    """Each part and the score of the pool's players, as transforms/rating does it."""
    out = pd.DataFrame(index=pool)
    for part in rating["parts"]:
        columns, weights = {}, {}
        for w in part["weights"]:
            v = metric_values(table.loc[pool], minutes.loc[pool], catalog, attempts, w["metric_id"], share)
            columns[w["metric_id"]] = percentiles(-v if w["direction"] == "lower_better" else v)
            weights[w["metric_id"]] = w["weight"]
        frame, weight = pd.DataFrame(columns), pd.Series(weights, dtype=float)
        out[part["id"]] = frame.mul(weight).sum(axis=1) / frame.notna().mul(weight).sum(axis=1).replace(0, np.nan)
    out["score"] = sum(part["share"] * out[part["id"]] for part in rating["parts"])
    return out


def old_score(
    position_group: str,
    pool: pd.Index,
    table: pd.DataFrame,
    minutes: pd.Series,
    catalog: dict,
    attempts: dict,
    share: float,
) -> pd.Series:
    """The score before this work: the plain mean of the position group's key metric percentiles."""
    columns = {}
    for metric_id, metric in catalog.items():
        if position_group not in metric["keyFor"]:
            continue
        v = metric_values(table.loc[pool], minutes.loc[pool], catalog, attempts, metric_id, share)
        columns[metric_id] = percentiles(-v if metric["polarity"] == "lower_better" else v)
    return pd.DataFrame(columns).mean(axis=1)


def possession(table: pd.DataFrame, pool: pd.Index) -> pd.Series:
    return table.loc[pool, "possession_share_minutes"] / table.loc[pool, "possession_minutes"]


def status(score: float) -> str:
    if pd.isna(score):
        return "none"
    return "weak" if score <= WEAK else "strong" if score >= STRONG else "typical"


def team_changes(before: pd.DataFrame, after: pd.DataFrame) -> dict[str, Any]:
    key = ["team_id", "position_group"]
    both = before.merge(after, on=key, how="outer", suffixes=("_before", "_after"))
    was, now = both["weighted_percentile_before"].map(status), both["weighted_percentile_after"].map(status)
    out: dict[str, Any] = {"teams": int(both["team_id"].nunique())}
    for name in ("weak", "strong"):
        changed = (was == name) != (now == name)
        out[name] = {
            "teams": int(both.loc[changed, "team_id"].nunique()),
            "gained": int(((now == name) & (was != name)).sum()),
            "lost": int(((was == name) & (now != name)).sum()),
            "before": int((was == name).sum()),
            "after": int((now == name).sum()),
        }
    either = ((was == "weak") != (now == "weak")) | ((was == "strong") != (now == "strong"))
    out["either"] = int(both.loc[either, "team_id"].nunique())
    moved = (both["weighted_percentile_before"] - both["weighted_percentile_after"]).abs() > 5e-7
    out["groups_moved"] = sorted(both.loc[moved, "position_group"].unique())
    return out


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml.midfield.checks", description=__doc__)
    ap.add_argument("--db", default=str(REPO / "data" / "build" / "scoutlens.duckdb"))
    ap.add_argument("--before", help="a database from before the ratings, to count the team positions that changed")
    args = ap.parse_args(argv)

    shared = load_shared()
    ratings, attempts = shared["ratings"], shared["attempts"]
    catalog = {m["id"]: m for m in shared["catalog"]}
    split = json.loads((ML_ROOT / "exports" / "midfield" / "midfield.json").read_text(encoding="utf-8"))
    data = load(Path(args.db))
    table, minutes = totals(data)

    rating = data["rating"]
    primary = rating[rating["is_primary"]]
    pools = {g: pd.Index(primary.loc[primary["rating_group"] == g, "player_id"]) for g in ratings}
    position = data["season"].set_index("player_id")["position_group"]
    mids = data["style"].set_index("player_id").index

    # The same sums over the full season must give the database's figures.
    off_style = float((style(table).loc[mids] - data["style"].set_index("player_id")[MEASURES]).abs().max().max())
    off_score = 0.0
    for group, pool in pools.items():
        mine = rating_score(ratings[group], pool, table, minutes, catalog, attempts, 1.0)["score"]
        stored = primary[primary["rating_group"] == group].set_index("player_id")["score"]
        off_score = max(off_score, float((mine - stored).abs().max()))

    rng = np.random.default_rng(SEED)
    matches = np.sort(data["minutes"]["match_id"].unique())
    same: list[float] = []
    compared: list[int] = []
    links: dict[tuple[str, str], list[float]] = {(g, v): [] for g in ratings for v in ("new", "old")}
    for _ in range(SPLITS):
        order = rng.permutation(matches)
        halves = [set(order[: len(order) // 2].tolist()), set(order[len(order) // 2 :].tolist())]
        half = [totals(data, h) for h in halves]
        enough = half[0][1][half[0][1] >= HALF_MINUTES].index.intersection(half[1][1][half[1][1] >= HALF_MINUTES].index)

        both = mids.intersection(enough)
        a, b = (groups(style(t).loc[both], split) for t, _ in half)
        same.append(float((a == b).mean()))
        compared.append(len(both))

        for group, pool in pools.items():
            keep = pool.intersection(enough)
            pg = ratings[group]["positionGroup"]
            wide = position[position == pg].index.intersection(enough)
            new = [rating_score(ratings[group], keep, t, m, catalog, attempts, 0.5)["score"] for t, m in half]
            old = [old_score(pg, wide, t, m, catalog, attempts, 0.5).loc[keep] for t, m in half]
            links[(group, "new")].append(float(new[0].corr(new[1])))
            links[(group, "old")].append(float(old[0].corr(old[1])))

    sizes = {g: len(pool) for g, pool in pools.items()}
    stability = float(np.mean(same))
    cb = pools["CB"]
    cb_scores = primary[primary["rating_group"] == "CB"].set_index("player_id")
    share = possession(table, cb)
    link_new = float(cb_scores.loc[cb, "score"].corr(share))
    cb_wide = position[position == "CB"].index.intersection(minutes[minutes >= 900].index)
    link_old = float(old_score("CB", cb_wide, table, minutes, catalog, attempts, 1.0).loc[cb].corr(share))

    print(f"full season recomputed: largest gap to the database, style {off_style:.2e}, score {off_score:.2e}")
    print(f"pool sizes: {', '.join(f'{g} {n}' for g, n in sizes.items())}")
    print(f"between roles: {int(primary['between_roles'].sum())}")
    print(
        f"same group in two random halves: {stability:.1%} (mean of {SPLITS} splits, "
        f"lowest {min(same):.1%}, about {np.mean(compared):.0f} players with {HALF_MINUTES}+ minutes in both)"
    )
    print(f"centre-back score against team possession: today {link_old:.2f}, new {link_new:.2f}")
    print(f"Defending against On the ball: {cb_scores['defending'].corr(cb_scores['on_ball']):.2f}")
    print("steadiness (r between random halves, then stepped up to a full season):")
    for group in ratings:
        for version in ("old", "new"):
            r = float(np.mean(links[(group, version)]))
            print(
                f"  {group} {'today' if version == 'old' else 'new'}: half r {r:.3f}, full season {2 * r / (1 + r):.3f}"
            )
    if args.before:
        import duckdb

        con = duckdb.connect(args.before, read_only=True)
        try:
            before = con.execute("SELECT team_id, position_group, weighted_percentile FROM position_strength").df()
        finally:
            con.close()
        print(f"team positions: {json.dumps(team_changes(before, data['strength']))}")

    checks = [
        (f"both midfield groups have at least {MIN_GROUP} players", min(sizes["MID6"], sizes["MID8"]) >= MIN_GROUP),
        (f"same group at least {MIN_SAME_GROUP:.0%} of the time", stability >= MIN_SAME_GROUP),
        (f"possession link under {MAX_POSSESSION_LINK:.2f}", abs(link_new) < MAX_POSSESSION_LINK),
    ]
    for name, passed in checks:
        print(f"{'pass' if passed else 'FAIL'}: {name}")
    if not all(passed for _, passed in checks):
        sys.exit(1)


if __name__ == "__main__":
    main()
