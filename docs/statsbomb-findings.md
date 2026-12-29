# StatsBomb Open Data: Scouting Capability Brief

**Status:** read-only discovery against the public StatsBomb Open Data repository
**Source:** `https://raw.githubusercontent.com/statsbomb/open-data/master/data/` (public, no credentials)
**Spec:** the StatsBomb Open Data spec PDFs that ship in the same repository (`doc/`)
**Reviewed:** 2026-12-07 (probe: `pnpm discovery:probe`, output in `discovery/samples/`)
**Scope:** what a football scouting app can produce from data we can actually read. Not a
rebuild of a club's recruitment system: there are no fees, wages, contracts or injuries here.

## How to read this document

This is a **frozen, public, historical** data set, not a live feed. Counts here are exact
for the probe date and will only change when StatsBomb publishes or corrects a match
(`last_updated` per match is the signal). Judge the product by three things: **shape**
(which entities exist and how they join), **samples** (`discovery/samples/*.json`, counts
and field summaries only) and **gaps** (section 10). Shape facts are stated as facts;
anything measured on one match is labelled "one-match sample".

Licence note: the samples contain **no StatsBomb rows**. See `docs/DATA_LICENCES.md`.

## 1. Verdict

| Question | Answer | Why |
|---|---|---|
| Can we build a credible scout for one historical season? | **Yes** | Four full league seasons exist for 2015/16: Premier League 380 of 380 matches, La Liga 380, Serie A 380, Ligue 1 377 of 380. |
| Can we build it for the current season? | **No** | Nothing after the published seasons; Understat is a possible source but its terms are unverified, so its adapter is off by default. |
| Can we use 360 tracking data? | **Only for tournaments**, and v1 does not need it | 12 of 80 competition-seasons have `match_available_360`; none is a full league season. Shot freeze frames cover the xG features. |
| Can we show player age? | **Not from StatsBomb** | Lineups carry no birth date (0 of 36 players in the one-match sample; the key list proves it). Enrich from Wikidata (CC0) and show a coverage %. |

**Recommended v1:** a "summer 2016 window" scout over Premier League 2015/16 (380 matches,
about 1.2 GB raw, built locally into a read-only DuckDB), with our own xG model, and the
other three leagues plus Euro 2024 and World Cup 2022 added later by configuration
(`docs/DATA_EXPANSION.md`).

## 2. Business and domain

Football recruitment asks "who should we sign, and why?" under three constraints this data
shapes directly:

- **Comparison needs a pool.** Percentiles and similarity only mean something against all
  players in the same competition and position group, which is why single-club seasons
  (section 6, trap 6) are excluded.
- **Position is not fixed.** A player's role changes inside a match and across a season
  (trap 5), so a "winger" is a statistical summary, not a label.
- **Minutes decide trust.** A per-90 rate on 90 minutes is noise. Thresholds are per
  competition kind (league 900, tournament 270) with provenance in `tunables.ts`.

The summer-2016 framing is honest: the app answers "who looked good in 2015/16", not "who
is good now".

## 3. What they already have vs what we would add

| Open Data already gives | ScoutLens adds |
|---|---|
| Event stream with locations, `statsbomb_xg` on every shot, freeze frames | Our own xG model (logistic regression and XGBoost), compared to `statsbomb_xg` on held-out matches |
| Lineups with minutes-bearing `positions[]` | Per-90 metrics, position-group percentiles, role clusters, similarity |
| Match results and teams | League table check against reality, PPDA, field tilt, exact Poisson-binomial xPts, goal-difference bridge |
| Raw JSON | A versioned, read-only DuckDB with `data_version`, a typed API, a grounded AI layer with evals |

## 4. Data model: verified grains

Four endpoints, one grain each (counts below are the one-match sample, match 3754217, a
PL 2015/16 fixture; see `discovery/samples/census-match-3754217.json`).

| Entity | Grain | Key fields | Use |
|---|---|---|---|
| Competition-season | one competition in one season | `competition_id`, `season_id`, `match_available`, `match_available_360` | Scope selection; the **trusted** 360 flag (trap 2) |
| Match | one match | `match_id`, `last_updated`, `match_status`, `match_status_360`, home/away team, `metadata.data_version` | Incremental re-ingest key (`last_updated`) |
| Lineup | one team in one match, N players | `player_id`, `player_name`, `player_nickname`, `jersey_number`, `country`, `cards`, `positions[]` (with `from`/`to` clock and reasons) | Minutes from `positions[]`; **no birth date** |
| Event | one thing that happened (about 3,700 per match, about 3.1 MB JSON) | `type`, `location`, `player`, `team`, type-specific object (`pass`, `shot`, `carry`...) | All event metrics |

One-match sample, events (3,732): 1,046 passes, 33 shots, 814 carries, 320 pressures. Every
shot (33 of 33) has `statsbomb_xg` and `freeze_frame`; 25 of 33 have `key_pass_id`; 9 of 33
are under pressure.

Field-presence rules (these are spec semantics, not nullability):

| Field | Presence rule | Pipeline rule |
|---|---|---|
| `pass.body_part` | absent on 55 of 1,046 passes | Absent = **unknown**, stored NULL. Never default to a foot. |
| `pass.outcome` | present on 183 of 1,046, **only on failure** | Absent = complete, by spec. |
| `under_pressure`, `counterpress`, `first_time` | key present only when true (750 events carry `under_pressure`) | Absent = false (`flag()` with a documented spec-backed default). |
| `location` | 3,704 of 3,732 events; max seen 120 by 80 | Events without a location (lineup, half start) stay NULL. |

## 5. Read API inventory

| Path (under `data/`) | Gives | Limitation |
|---|---|---|
| `competitions.json` | 80 competition-seasons, `match_available`, `match_available_360` | Single-club seasons look like leagues (trap 6) |
| `matches/<cid>/<sid>.json` | All matches of one competition-season | `match_status_360` is unreliable (trap 2); a few matches have null `data_version` |
| `lineups/<match_id>.json` | Two teams, players, positions, cards | No birth date |
| `events/<match_id>.json` | The full event stream | About 3.1 MB per match; no paging, no filters (static files) |
| `three-sixty/<match_id>.json` | Freeze frames for tournaments | **Not ingested in v1** |

Static files on GitHub's raw host: no authentication, no paging and no server-side filters,
so the Q3/Q5 failure modes (lying `TotalCount`, ignored filters) do not apply. What does
apply is **claimed versus retrieved**: the manifest records the match count claimed by
`matches/` against the files actually fetched, and the build fails if they differ.

## 6. Integration quirks (traps)

Each trap is a pipeline rule, a `DOMAIN_NOTES` entry for the AI agent and a test.

1. **Coordinates are in the acting team's frame** (120 by 80, attacking left to right).
   Opponent events must be flipped (`120-x`, `80-y`) before PPDA, field tilt or a team
   defensive map. Otherwise pressing maps are mirrored.
2. **`match_status_360` is wrong for PL 2015/16.** The probe finds 180 matches "scheduled"
   and 200 "processing" (380 of 380 non-null) while the competitions-level
   `match_available_360` is `null`. Trust the competitions-level field. All 12 competitions
   with a non-null `match_available_360` are tournaments, single-club releases or
   non-target competitions.
3. **Windows encoding.** Reading through a locale stdin produced mojibake ("CÃ©sar").
   Always decode bytes as UTF-8 explicitly (`TextDecoder('utf-8')`); the probe does.
4. **Own goals are not shots and have no xG.** The match carries `Own Goal For` and
   `Own Goal Against` events (2 in the sample match). The goal-difference bridge needs a
   residual "own goals" bar so it closes exactly.
5. **Positions change within a match** (`positions[]`). The season position group is the
   **mode by minutes**, not the first listed position (28 of 36 sample players have a
   non-empty `positions[]`; the rest never took the pitch).
6. **Single-club seasons look like leagues.** Bundesliga 15/16 and 23/24, La Liga 20/21,
   Ligue 1 21/22 and 22/23 and MLS 2023 hold one club's matches (34, 34, 35, 26, 32 and 6).
   Classify by the share of teams holding at least two thirds of the busiest team's
   matches: all four target leagues score 20 of 20; Euro 2024 scores 8 of 24 and World Cup
   2022 8 of 32, which is the tournament signature.
7. **A carry's time runs to the next event.** `events` keeps a start time only, so how long a
   carry lasted is the gap to the next event of the same match and period. That is good enough
   over a run of 10 m and 2 s or more and useless for short ones, and it gives no top speed.
   There is no tracking data, so nothing is known about runs without the ball (speed on the
   ball, `docs/METRICS.md`).

Other quirks: `last_updated` is set on all 380 PL matches (the idempotency key);
`metadata.data_version` is `null` on 1 Serie A and 1 Ligue 1 match (keep the match, store
NULL, warn in the manifest; do not drop it). Planning-time inspection of a PL match showed
`data_version` 1.1.0 and `shot_fidelity_version` / `xy_fidelity_version` 2; the probe does
not re-measure the fidelity versions.

## 7. Analytics the data supports

All computed in the pipeline into DuckDB, each with a hand-computed fixture test
([METRICS.md](METRICS.md)).

- **Player:** per-90 rates, percentiles within competition and position group (pool below
  the minimum size gives NULL), xG and xA, progressive passes and carries (Wyscout rule,
  yards), key metrics by position group, form trend (last 5 versus previous 5 matches).
- **Similarity and roles:** cosine on z-scored vectors, seeded k-means per position group.
- **Team:** PPDA (flipped frame), field tilt, directness, chance quality, exact
  Poisson-binomial xPts over shot xG, position strength, goal-difference bridge.
- **Match replay:** running score, cumulative xG, momentum from rolling xT, substitution impact.

## 8. The named feature: "Who should we sign, and why?"

Restated: given a team's weakest positions, shortlist players who would fix them, and show
the evidence. The rule, as pseudocode:

```
weak = positions of team T ranked lowest by position_strength
for p in weak:
    pool = players where position_group = p and minutes >= minPoolSize(comp kind)
    rank by role-weighted cosine similarity to T's best player at p, or by key-metric percentile
    show: top 3 shared traits, biggest difference, minutes, data window, age if known
```

This data cannot show whether a flagged player later moved up. The
[case study](case-study/WRITEUP.md) tests something narrower: how the picks did in the second half
of the season.

## 9. Other patterns the same data supports

Anomaly flags on a player's form series; "points left on the table" (xPts minus Pts);
substitution impact with equal windows; weak-position pre-filtered search.

## 10. What we cannot build, and why

- **Transfer fees, wages, market values, contracts:** absent from the data. The headline is
  points left on the table, never money.
- **Injuries, availability:** absent.
- **Physical and tracking metrics** (distance, sprints): absent; 360 is tournaments only.
- **Off-ball movement** outside 360.
- **Current-season form:** the newest league season is 2015/16.
- **Individual xG-against attribution:** event data cannot attribute chances conceded to
  one defender, so the squad lab reports xG-for only with an explicit reason.
- **Age without enrichment:** only via Wikidata, with coverage stated (section 12).
- **A full-season league table for Ligue 1:** 377 of 380 matches, so its table and xPts
  carry a coverage caveat.

## 11. Open questions

None blocking. StatsBomb confirmation of the public-demo posture was declined by the owner;
the risk is recorded in `docs/DATA_LICENCES.md` and [ADR 0007](adr/0007-licence-posture-public-demo.md).

## 12. Wikidata age coverage

Measured 2026-12-25 on `pl1516` (`pnpm data:enrich-age --scope=pl1516`, 644 players):

| Outcome | Players | Share |
|---|---|---|
| Birth date applied (one corroborated candidate, or chosen in review) | 600 | **93.2%** |
| Ambiguous: sent to `data/review/wikidata-ambiguous.csv` (kept NULL until a reviewer picks) | 25 | 3.9% |
| Unknown: no Wikidata footballer with that name (kept NULL) | 19 | 3.0% |

Of the 494 players with at least 90 minutes played, 479 (97.0%) have an age. Of the 600,
493 were corroborated by country and club, 33 by club only, 72 by country only (unused
substitutes, who have no recorded club) and 2 were chosen in review. Ambiguous reasons: 10
where neither country nor club agreed, 9 where Wikidata holds two birth dates for one person,
5 with two or three same-name candidates, and 1 where the club is not on the Wikidata item.
A wrong age is worse than none, so none of these is guessed.

How it works: `data/pipeline/src/enrich/wikidata*.ts`. The decision for every player is kept in
`data/review/wikidata-state.<scope>.json` (the reviewed mapping, gitignored: back it up) and
re-applied by every `data:build`, so ages survive a rebuild. To resolve a review row, fill
`chosen_qid` (and `chosen_birth_date` when that item holds several dates) and run the command
again; a blank row stays unknown.

## Corrections to earlier assumptions

| Earlier assumption | Verified result |
|---|---|
| Full league seasons exist across many seasons | Only **2015/16** has full seasons for four leagues; other league seasons hold one club's matches (trap 6) |
| 360 data is available for league matches | Only tournaments and single-club releases (12 of 80 competition-seasons); `match_status_360` on PL matches is misleading |
| Player age is in the lineups | No birth date field (0 of 36 players; key list in `census-match-3754217.json`) |
| Ligue 1 2015/16 has 380 matches | **377**; the other three leagues have 380 |
| Missing `body_part` on a pass means a default foot | Absence means unknown; stored as NULL |
| Missing `outcome` on a pass is missing data | Absence means the pass was complete (present only on failure) |
| "Change in team xG against" for an incoming player | Not attributable from events; xG-for only |
| "Value left on the table" in money | No money in the data; points left on the table (xPts minus Pts) |
| xPts by "Poisson simulation" | Exact Poisson-binomial over shot xG (deterministic); Poisson-on-total kept as a comparison |
| "Current-season xG" | Impossible from StatsBomb; the UI states the data window everywhere |
