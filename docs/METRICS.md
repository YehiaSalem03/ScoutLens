# Metrics

How every published metric is defined, computed and tested. Player metrics are specified
here (Phase 2c); team metrics get their own sections in Phase 2d.

- Source of truth for the list, polarity, applicable groups and key metrics:
  `packages/shared/src/metrics-catalog.ts`. Thresholds: `packages/shared/src/tunables.ts`
  (each with provenance).
- Implementation: SQL in `data/pipeline/src/transforms/player/sql.ts`, run by
  `applyPlayerMetrics`. Tests run that SQL over hand-placed events
  (`data/pipeline/src/transforms/player/*.test.ts`); the numbers in them are counted by hand.
- All coordinates are in the acting team's frame (120 x 80 yards, attacking left to right).
  A player's own actions never need flipping.

## Season, minutes, position group

| Item | Definition | Edge cases | Test |
|---|---|---|---|
| Minutes | `player_match.minutes` (derived from lineup `positions[]` in the pipeline). `player_season.minutes` is per (comp_season, player, team); eligibility uses the total over all teams. | NULL or 0 minutes: no `player_season` row. | `season.test.ts` (minutes and NULL/zero) |
| Matches | Matches with minutes > 0 for that team. | | `season.test.ts` |
| Season position group | Mode by minutes over all `player_match_position` spells in the comp_season (all teams); ties go to the earliest match. Same value on every team row. | A player with no spell that maps to a group gets NULL and is ranked nowhere (`pool_size` 0). | `season.test.ts` (mode, tie, no group) |
| Age at start | (first match date of the comp_season minus birth date) / 365.25. | Unknown birth date: NULL. | `season.test.ts` (age) |
| Moved clubs | One `player_season` row per team; metrics are one row per player per comp_season (the PK has no team). | | `season.test.ts` |

## Per-90, rates, percentile, vector

- **Per-90** = total x 90 / minutes, published only when total minutes >= 900 (league) or
  270 (tournament); otherwise `per90` is NULL and the total is still stored.
  Test: `season.test.ts` (eligibility), `metrics.test.ts` (scaling, player 1 plays 45 minutes).
- **Rate metrics** (pass completion, dribble success, tackle success) store the percentage
  (0-100) in `total`, `per90` is NULL. They rank only with minutes eligibility and at least the
  attempts in `metrics.minRateAttempts` (200 passes, 20 dribbles, 20 tackles).
- **Percentile** = (below + 0.5 x ties) / n x 100 within comp_season x position group, where
  ties include the player. NULL if the player has no value (under the minutes bar), the metric
  is not ranked for the group, or the pool has fewer than 20 players. `pool_size` is the number
  of players with a value. Ranking uses the per-90 (count metrics) or the percentage (rates).
  **Polarity is applied**: for `lower_better` metrics the ranking is reversed, so a high
  percentile always means good; `neutral` metrics rank by raw value and are never highlighted.
  Test: `percentile.test.ts` (5-player pool with ties, lower-is-better, small pool, minutes bar).
- **Vector** (`player_vector.z`): z-score of each per-90 metric ranked for the group, pooled
  over every loaded comp_season of that group, population sd; a zero-variance dimension is 0.
  Only minutes-eligible players get a vector. Dimension order = `vectorMetricIds(group, availability)`
  in the catalog (catalog order, per-90 metrics for the group, model-dependent ones dropped when
  the model was not applied). Test: `percentile.test.ts` (player_vector).
- **Models not applied** (`shots.xg` or `events.xt_added` all NULL): npxG, xA and xT added are
  NULL, not 0, and leave the vector. Test: `percentile.test.ts` (models not applied).

## Position groups and key metrics

Groups: GK, CB, FB (incl. wing backs), DM_CM, AM_W (incl. wide midfielders), ST
(`standardise/positions.ts`). Which metrics are ranked for a group, and which are key (weak
positions in 2d, key-metrics table in 3c), are the `groups` and `keyFor` fields of the catalog:

| Group | Key metrics |
|---|---|
| GK | pass completion, progressive passes |
| CB | progressive passes, pass completion, tackle success, interceptions |
| FB | xA, progressive passes, progressive carries, tackles won, interceptions |
| DM_CM | progressive passes, pass completion, xT added, tackles won, interceptions |
| AM_W | npxG, xA, key passes, dribbles completed, progressive carries |
| ST | non-penalty goals, non-penalty shots, npxG, xA, touches in the box |

## Metric definitions

Each metric has a hand-computed test in `metrics.test.ts` (`EXPECT` table, one row per catalog
metric; a test fails if a catalog metric has no row). Event names are the standardised
`events.type` / `outcome` values.

| Metric (id) | Polarity | Formula and inputs | Edge cases |
|---|---|---|---|
| Non-penalty goals (`np_goals`) | higher | `shots` with `is_goal` and not `is_penalty` | Own goals are not shots by the scorer. |
| Non-penalty shots (`np_shots`) | higher | `shots` not `is_penalty` | |
| Non-penalty xG (`npxg`) | higher | sum of own-model `shots.xg`, not penalties | NULL when no xG applied. |
| xA (`xa`) | higher | sum of `shots.xg` where `shots.key_pass_id` is the player's pass event | Shots with no key pass (penalties, rebounds) assist nobody. NULL when no xG applied. |
| Key passes (`key_passes`) | higher | count of shots whose `key_pass_id` is the player's pass | |
| Assists (`assists`) | higher | as key passes, where the shot `is_goal` | |
| Touches in the box (`box_touches`) | higher | touches (below) with x >= 102 and 18 <= y <= 62 | Receipts and carries are not touches. |
| Dribbles completed (`dribbles_completed`) | higher | `Dribble` with outcome `Complete` | |
| Dribble success (`dribble_success_pct`) | higher | 100 x completed / all `Dribble` | No attempts: NULL. |
| Progressive passes (`progressive_passes`) | higher | see below | Throw-ins excluded, completed only. |
| Progressive carries (`progressive_carries`) | higher | see below | Missing end location: not progressive. |
| Pass completion (`pass_completion_pct`) | higher | 100 x `Complete` / all `Pass` except `Injury Clearance` | `Unknown`, `Out`, `Incomplete`, `Pass Offside` count as attempted, not complete. |
| xT added (`xt_added`) | higher | sum of `events.xt_added` over the player's `Pass` and `Carry` events | Failed passes add 0 (2b); NULL when no xT grid applied. |
| Tackles won (`tackles_won`) | higher | `Duel` with outcome `Won`, `Success In Play` or `Success Out` | See the tackle note. |
| Tackle success (`tackle_win_pct`) | higher | 100 x tackles won / `Duel` with any outcome | |
| Interceptions (`interceptions`) | higher | `Interception` with a successful outcome (same three) | Lost interceptions are not counted. |
| Blocks (`blocks`) | higher | `Block` | |
| Clearances (`clearances`) | neutral | `Clearance` | Volume reflects pressure faced as much as skill. |
| Ball recoveries (`ball_recoveries`) | higher | `Ball Recovery` | |
| Pressures (`pressures`) | higher | `Pressure` | A style signal, not a key metric. |
| Fouls committed (`fouls_committed`) | lower | `Foul Committed` | |
| Fouls won (`fouls_won`) | higher | `Foul Won` | |
| Dispossessed (`dispossessed`) | lower | `Dispossessed` | |
| Miscontrols (`miscontrols`) | lower | `Miscontrol` | |
| Dribbled past (`dribbled_past`) | lower | `Dribbled Past` | |
| Goalkeeper actions (`gk_actions`) | neutral | `Goal Keeper` events | See the goalkeeper note. |

Every polarity has a one-line provenance in the catalog (`polarityProvenance`).

### Progressive pass and carry (Wyscout, in yards)

Gain = distance to the goal centre (120, 40) at the start minus at the end. A move is
progressive if the gain reaches the threshold for where it starts and ends (halves split at
x = 60): both in the own half 30 m, crossing halves 15 m, both in the opponent half 10 m. Metres
are converted to StatsBomb yards (x 1.0936: 32.8, 16.4 and 10.9 yd). Passes must be completed.
Carries are always completed. Backward moves have a negative gain and never count.
Tests: `progressive.test.ts` (15 cases including the exactly-30-yard and exactly-10-yard
non-progressive boundaries, the throw-in rule, a diagonal, missing coordinates).

**Throw-in rule.** The standardised events do not keep the pass subtype, so a throw-in is
approximated as the first `Pass` of a possession whose `play_pattern` is `From Throw In`
(the pattern applies to the whole possession, so later passes in it still count).

### Touches and the heatmap

`heatmap_bins` counts "touches" per player per comp_season on a 24 x 16 grid (5-yard bins,
x/y clamped so x = 120 and y = 80 fall in the last bin). A touch is an on-ball action with a
location: `Pass`, `Shot`, `Dribble`, `Miscontrol`, `Dispossessed`, `Clearance`, `Interception`,
`Ball Recovery`, `Block`, `Goal Keeper`. `Ball Receipt*` and `Carry` are left out because a
receive-carry-pass sequence is one touch and would otherwise be counted three times.
Test: `metrics.test.ts` (player_season and heatmap_bins).

## Known limits (honest list)

- **Tackles vs aerials.** The standardised `Duel` events keep no duel subtype. In StatsBomb a
  tackle carries an outcome and an aerial lost has none, so "tackle" is `Duel` with a non-NULL
  outcome. Aerial duels won are not derivable and are not published.
- **Goalkeeper shot-stopping** (save %, PSxG minus goals against) needs the goalkeeper event
  subtype, which is not kept. GK key metrics are therefore only distribution (pass completion,
  progressive passes). Revisit by keeping `goalkeeper.type` in the standardise step.
- **Penalty takers and own goals**: penalties are excluded from np_* metrics; own goals are
  not credited to anyone.
- **Percentiles are polarity-adjusted**: do not flip them again in the UI.
