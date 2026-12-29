# Metrics

How every published metric is defined, computed and tested. Player metrics are specified
here; team metrics follow under "Team metrics".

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
- **Rate metrics** (pass completion, pass completion under pressure, dribble success, tackle
  success, aerial win rate, share of pressures that are counterpresses, cross accuracy and the team's
  share of passes while on the pitch) store the percentage (0-100) in `total`, `per90` is NULL. They
  rank only with minutes eligibility and at least the attempts in `metrics.minRateAttempts` (200
  passes, 40 pressured passes, 20 dribbles, 20 tackles, 20 aerials, 50 pressures, 30 crosses). The
  team's share of passes is measured in minutes, so in effect only the minutes bar applies to it.
- **Percentile** = (below + 0.5 x ties) / n x 100 within comp_season x position group, where
  ties include the player. NULL if the player has no value (under the minutes bar), the metric
  is not ranked for the group, or the pool has fewer than 20 players. `pool_size` is the number
  of players with a value. Ranking uses the per-90 (count metrics) or the percentage (rates).
  **Polarity is applied**: for `lower_better` metrics the ranking is reversed, so a high
  percentile always means good; `neutral` metrics rank by raw value and are never highlighted.
  Test: `percentile.test.ts` (5-player pool with ties, lower-is-better, small pool, minutes bar).
- **Vector** (`player_vector.z`): z-score of each per-90 metric ranked for the group (except
  panel metrics and those marked "not in the similarity vector"), pooled
  over every loaded comp_season of that group, population sd; a zero-variance dimension is 0.
  Only minutes-eligible players get a vector. Dimension order = `vectorMetricIds(group, availability)`
  in the catalog (catalog order, per-90 metrics for the group, model-dependent ones dropped when
  the model was not applied). Test: `percentile.test.ts` (player_vector).
- **Models not applied** (`shots.xg` or `events.xt_added` all NULL): npxG, xA and xT added are
  NULL, not 0, and leave the vector. Test: `percentile.test.ts` (models not applied).

## Reliability and game state

- **Per-match counts** (`player_match_metric`): every published and support count, per player
  and match, with that match's minutes. It reuses the season SQL (`MATCH_COUNT_SQL`), so a sum
  over a season equals `player_season_metric.total`. Sparse: no row means zero.
  Test: `reliability.test.ts`.
- **Split-half reliability** (`metric_reliability`, one row per competition-season and catalog
  metric): a player's matches are numbered by date and split into odd and even halves. Per-90
  (or the rate) is computed per half for players with at least `reliability.minHalfMinutes`
  (450) in both halves, only in position groups the metric is ranked for. `r_half` is the Pearson
  r across those players, NULL under `reliability.minPlayers` (10) or when a metric never varies.
  `minutes_to_reliable` applies Spearman-Brown to reach `reliability.targetR` (0.7): with a half
  length of L minutes, k = target x (1 - r) / (r x (1 - target)) and minutes = k x L. It is NULL
  when r is NULL or not above 0. Metrics whose model was not applied get a row with NULL r.
  Tournaments rarely reach the half-minutes bar, so most of their rows are NULL.
- **`reliable`** on a key-metrics row (API): true when the player's season minutes reach
  `minutes_to_reliable`, false when they do not or when r is not above 0, null when reliability
  was not measured. A page may call false a "low sample"; it is not a verdict on the player.
- **Score timeline** (`match_state_timeline`): per team and match, the score difference over
  elapsed play time in seconds. Goals are `shots.is_goal` plus `Own Goal For` events, in playing
  periods only (a shoot-out is ignored). Elapsed time stacks the real length of each period (the
  latest clock reading in it), so first-half stoppage time counts.
- **Game-state split** (`player_season_state_metric`): for the metrics flagged `gameState` in
  the catalog (`np_shots`, `npxg`, `progressive_passes`, `progressive_carries`, `pressures`,
  `interceptions`), the player's total, minutes and per-90 while his team was winning, drawing
  and losing. A player's on-pitch interval is [start, start + minutes], where a starter starts at
  0 and a substitute when his Substitution event fired, so a sending-off or injury that cut his
  match short is covered without a card field, and state minutes add up to match minutes within
  a minute. An action counts under the state at the moment it happened, closed on the right: a
  goal-scoring shot counts under the score before the goal. The `game_state` player card lays the
  three states out as columns and names any state under `gameState.minStateMinutes` (180) in a
  caveat. Test: `game-state.test.ts`.

## Position groups and key metrics

Groups: GK, CB, FB (incl. wing backs), DM_CM, AM_W (incl. wide midfielders), ST
(`standardise/positions.ts`). Which metrics are ranked for a group, and which are key (weak
positions, key-metrics table), are the `groups` and `keyFor` fields of the catalog:

| Group | Key metrics |
|---|---|
| GK | pass completion, progressive passes, goals prevented |
| CB | progressive passes, pass completion, tackle success, interceptions |
| FB | xA, progressive passes, progressive carries, tackles won, interceptions |
| DM_CM | progressive passes, pass completion, xT added, tackles won, interceptions |
| AM_W | npxG, xA, key passes, dribbles completed, progressive carries |
| ST | non-penalty goals, non-penalty shots, npxG, xA, touches in the box |

## Position ratings

Centre-backs, holding midfielders (6) and box-to-box or playmaking midfielders (8) each have a rating of their own, from 0 to 100. Other positions have none. The weights are in `packages/shared/src/ratings.ts` and nowhere else. The pipeline builds the ratings after the player metrics and before the team metrics (`data/pipeline/src/transforms/rating`), with tests in `rating.test.ts` over hand-worked figures.

The key metrics above are unchanged. Similar players, player types, the type test and the case study still use them.

### Who is rated

A player needs the minutes bar of the season percentiles (900 in a league, 270 in a tournament) and a main position group of CB or DM_CM. Everyone else has no rating.

### The two midfield groups

Position names cannot separate a 6 from an 8, so the split uses how a midfielder plays, never how well. Four season measures per player, from all their located actions except `Ball Receipt*`:

| Measure (`midfield_style`) | Definition |
|---|---|
| `height` | Average x of those actions. |
| `defend_share` | Share of them that are a Duel, Interception, Ball Recovery, Block, Clearance, Pressure, Foul Committed or Dribbled Past. |
| `create_share` | (key passes + passes into the box + shots + touches in the box) / actions. The overlap between these is intended. |
| `final_third_share` | Passes into the final third / completed passes. |

- **Fit.** k-means with two groups over the rated DM_CM players, each measure standardised with the pool's mean and sample standard deviation, 40 seeded restarts (`data/ml/ml/midfield`). The group whose centre defends more is the 6. The means, spreads and centres are committed as `data/ml/exports/midfield/midfield.json` with a content id, and `data:build` only applies them.
- **Refit.** `node scripts/ml.mjs midfield --parquet ../build/parquet` after a `data:build`, then build again.
- **Between roles.** When the distance to the nearer centre is at least 0.75 of the distance to the other, the player is between roles. They count in the pool of the nearer group only, and are also given a score and rank in the other.
- **Why two groups and not three.** A third group would have had under 20 players, the smallest pool a percentile is worked out for.

### The score

- **Percentile.** Each stat is ranked inside the rating group's own pool with the formula of the season percentiles, and high is always good. A player between roles is placed in the second pool without being counted for anyone else in it.
- **Missing stats.** A success rate with too few attempts is left out, and the other weights of its part share its place. A pool with under 20 values gives no percentile. A player with a whole part missing has no score.
- **Score.** A part is the weighted average of its percentiles. The centre-back score is 0.8 x Defending + 0.2 x On the ball. A midfield rating has one part.
- **Rank.** By score, then minutes, then the lower player id.

### The weights and their reasons

The weights are football judgement. They were fixed before the real build and were not fitted to any result.

| Rating | Stat | Weight | Reason |
|---|---|---|---|
| CB: Defending (80%) | `interceptions` | 4 | Reading a pass and cutting it out is central to the job. |
| CB: Defending (80%) | `aerials_won` | 3 | Centre-backs deal with most of the high balls into their area. |
| CB: Defending (80%) | `aerial_win_pct` | 3 | Winning the header matters as much as how often one comes. |
| CB: Defending (80%) | `tackles_won` | 3 | Takes the ball off an attacker directly. |
| CB: Defending (80%) | `clearances` | 2 | Removes danger, though a team under pressure makes more of them. |
| CB: Defending (80%) | `blocks` | 2 | Stops shots and passes on their way to goal. |
| CB: Defending (80%) | `dribbled_past` | 2 | Being beaten by a dribble leaves the goal exposed. |
| CB: Defending (80%) | `tackle_win_pct` | 1 | Counts least because centre-backs make too few tackles for a steady rate. |
| CB: On the ball (20%) | `progressive_passes` | 4 | Passing forward is how a centre-back starts attacks. |
| CB: On the ball (20%) | `progressive_carries` | 1 | Running the ball forward helps, but is a smaller part. |
| 6 | `tackles_won` | 4 | Winning the ball in front of the defence is the core job. |
| 6 | `interceptions` | 4 | Cutting out passes protects the defence. |
| 6 | `ball_recoveries` | 4 | Picking up loose balls keeps attacks from restarting. |
| 6 | `dribbled_past` | 2 | Being beaten by a dribble opens the way to the defence. |
| 6 | `progressive_passes` | 2 | Moves the ball on once it has been won. |
| 6 | `aerials_won` | 1 | High balls in midfield count, but are a smaller part. |
| 6 | `pass_completion_pct` | 1 | Keeping the ball matters, but depends a lot on the team. |
| 8 | `progressive_passes` | 4 | Passing forward is the core of the job. |
| 8 | `xt_added` | 4 | Measures how much passes and carries move play into danger. |
| 8 | `xa` | 3 | Shows the quality of the chances set up for others. |
| 8 | `key_passes` | 2 | Shows how often a pass leads to a shot. |
| 8 | `progressive_carries` | 2 | Running the ball forward breaks lines. |
| 8 | `npxg` | 2 | An 8 is expected to get into positions to score. |
| 8 | `tackles_won` | 2 | An 8 also has to win the ball back. |
| 8 | `ball_recoveries` | 2 | Picking up loose balls is part of covering both boxes. |

`dribbled_past` counts the other way round: fewer is better.

Other choices:

- **Pass accuracy does not rate a centre-back.** Across the 62 rated centre-backs its correlation with the team's possession is 0.81, so it mostly describes the team.
- **No possession-adjusted stats.** In a trial they over-corrected and favoured defenders in big teams.
- **Clearances count as good here**, although the app calls them neutral elsewhere, because a team under pressure makes more of them. That is why their weight is low.
- **Tackle success weighs least.** Its odd and even match correlation is 0.31, because centre-backs make few tackles.
- **Defending and On the ball are shown apart.** They are almost unrelated (correlation -0.02).

### Where the ratings are used

- **Position strength** for CB and DM_CM is the minutes-weighted mean of each player's own rating. A player with no rating carries no weight. Other groups keep the mean of the key metrics.
- **The chat** states a player's rating and rank, ranks centre-backs, 6s and 8s one group at a time, and gives a team's CB and DM_CM strength as an average rating. For a rated midfielder, the percentiles of the rating's own stats come from the 6 or 8 pool and name it. ADR 0012 lists how the wording is checked.
- **The frozen build** of the case study skips ratings, so its tables are unchanged.
- **Data version.** A `ratings_id` (weights and centres) is part of `data_version`.
- **Tables.** `player_rating` (one row per player and group), `player_rating_metric` (weight and percentile of each stat) and `midfield_style`.

### What was checked

Premier League 2015/16. Three checks were fixed before the real build, and all passed. `data/ml/reports/ratings/checks.md` has the details, and `python -m ml.midfield.checks` (from `data/ml`) repeats them.

| Check | Needed | Result |
|---|---|---|
| Players in each midfield group | at least 20 | 36 and 31 |
| Same group in two random halves of the season | at least 80% | 88% |
| Centre-back score against team possession | under 0.30 | 0.19 (0.63 with the key metrics) |

### Limits

- **Not shown to pick better players.** The ratings are meant as a fairer comparison. In a trial of the case study's January test with them, ScoutLens had about 12 hits of 25, against 13 with the key metrics.
- **The season's ending was known** when the weights were chosen.
- **Positioning cannot be seen.** A defender who is in the right place and never has to act gets no credit.
- **The centre-back rating is less steady** than before, because defending is noisier than passing.
- **All-round midfielders can drop**, because each is compared first with one group and its stats.
- **One league and one season.** The centres were fitted on it and would be applied unchanged to another.

## Metric definitions

Each metric has a hand-computed test in `metrics.test.ts` (`EXPECT` table, one row per catalog
metric; a test fails if a catalog metric has no row). Event names are the standardised
`events.type` / `outcome` values.

| Metric (id) | Polarity | Formula and inputs | Edge cases |
|---|---|---|---|
| Non-penalty goals (`np_goals`) | higher | `shots` with `is_goal` and not `is_penalty` | Own goals are not shots by the scorer. |
| Non-penalty shots (`np_shots`) | higher | `shots` not `is_penalty` | |
| Non-penalty xG (`npxg`) | higher | sum of own-model `shots.xg`, not penalties | NULL when no xG applied. |
| Shot placement (`shot_placement`) | higher | sum of `shots.xgot - shots.xg` over the player's non-penalty on-target shots | Post-shot xG (xGOT, `data/ml/reports/xgot/model_card.md`) is NULL off target, so only on-target shots count. Not in the similarity vector. NULL when no xG applied. |
| xA (`xa`) | higher | sum of `shots.xg` where `shots.key_pass_id` is the player's pass event | Shots with no key pass (penalties, rebounds) assist nobody. NULL when no xG applied. |
| Key passes (`key_passes`) | higher | count of shots whose `key_pass_id` is the player's pass | |
| Assists (`assists`) | higher | as key passes, where the shot `is_goal` | |
| Touches in the box (`box_touches`) | higher | touches (below) with x >= 102 and 18 <= y <= 62 | Receipts and carries are not touches. |
| Dribbles completed (`dribbles_completed`) | higher | `Dribble` with outcome `Complete` | |
| Dribble success (`dribble_success_pct`) | higher | 100 x completed / all `Dribble` | No attempts: NULL. |
| Progressive passes (`progressive_passes`) | higher | see below | Throw-ins excluded, completed only. |
| Progressive carries (`progressive_carries`) | higher | see below | Missing end location: not progressive. |
| Pass completion (`pass_completion_pct`) | higher | 100 x `Complete` / all `Pass` except `Injury Clearance` | `Unknown`, `Out`, `Incomplete`, `Pass Offside` count as attempted, not complete. |
| Pass completion under pressure (`pass_completion_under_pressure_pct`) | higher | 100 x `Complete` / all `Pass` with `under_pressure` (same exclusions as pass completion) | Ranked for CB, FB, DM_CM and AM_W; needs 40 pressured attempts. No attempts: NULL. |
| xT added (`xt_added`) | higher | sum of `events.xt_added` over the player's `Pass` and `Carry` events | Failed passes add 0; NULL when no xT grid applied. |
| VAEP (`vaep`) | higher | sum of `action_value.vaep` over the player's actions | Possession value (Decroos et al. 2019, written in `data/ml/ml/vaep`): the rise in the team's chance of scoring minus the rise in its chance of conceding within the next ten actions, from two gradient-boosted models cross-fitted by match so every action is rated out of fold (`data/ml/reports/vaep/model_card.md`). NULL when the VAEP models were not applied. Not in the similarity vector. |
| VAEP from passes, carries, take-ons, shots, defending (`vaep_pass`, `vaep_carry`, `vaep_dribble`, `vaep_shot`, `vaep_defend`) | higher | the same sum over one action group | Groups: passes (open play, crosses, corners, free kicks, throw-ins, goal kicks), carries, take-ons, shots (penalties included), defending (tackles, interceptions, clearances, blocks, recoveries, lost aerial duels). Keeper actions, fouls and bad touches are in `vaep` only. Not in the similarity vector. |
| Tackles won (`tackles_won`) | higher | `Duel` with outcome `Won`, `Success In Play` or `Success Out` | See "Known limits". |
| Tackle success (`tackle_win_pct`) | higher | 100 x tackles won / tackles (`Duel` with `duel_type = 'Tackle'`) | Tackles changed from "`Duel` with any outcome" to `duel_type`; identical on StatsBomb data, which gives no outcome to an aerial. |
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
| Goals prevented (`gk_goals_prevented`) | higher | sum of `shots.xgot` minus goals over the non-penalty on-target shots the keeper faced; the keeper is `shots.gk_id`, read from the shot's freeze frame | Shots with no freeze frame (under 1%) cannot be attributed and are left out. Does not separate keeper from defence. Not in the similarity vector. Per 90 of the keeper's minutes. |
| Goalkeeper actions (`gk_actions`) | neutral | `Goal Keeper` events | All event subtypes are counted together, so volume alone says nothing about quality. |
| Aerial duels won (`aerials_won`) | higher | events with `aerial_won` (the winner's `Pass`, `Clearance`, `Miscontrol` or `Shot`) | Panel metric, see below. |
| Aerial duels lost (`aerials_lost`) | neutral | `Duel` with `duel_type = 'Aerial Lost'` | Volume mixes how often a player goes up with how often they lose; the rate is the judgement. Panel metric. |
| Aerial win rate (`aerial_win_pct`) | higher | 100 x aerials won / (won + lost); the denominator is the support count `aerial_duels` | Needs 20 aerial duels to rank. No duels: NULL. Panel metric. |
| Tackles won, possession-adjusted (`tackles_won_padj`) | higher | `tackles_won` x the player's possession factor (below) | Panel metric; the raw `tackles_won` is unchanged and shown beside it. |
| Interceptions, possession-adjusted (`interceptions_padj`) | higher | `interceptions` x the same factor | Panel metric; the raw `interceptions` is unchanged and shown beside it. |
| Shot-creating actions (`sca`) | higher | per shot, the shooting team's last two shot-creating actions before it in the same possession, each credited to its player | See "Chance creation". Penalties count; the shoot-out does not. Panel metric. |
| Goal-creating actions (`gca`) | higher | the shot-creating actions whose shot `is_goal` | Own goals are not shots, so they create nothing. Panel metric. |
| xG chain (`xg_chain`) | higher | sum over possessions ending in a non-penalty shot of the possession's summed `shots.xg`, once per player who took part | NULL when no xG applied. Panel metric. |
| xG buildup (`xg_buildup`) | higher | xG chain over only the possessions where the player did something other than shoot, make a key pass or carry | NULL when no xG applied. Panel metric. |
| Counterpressures (`counterpressures`) | higher | `Pressure` with `events.counterpress` | StatsBomb's flag: a pressure within 5 seconds of the team losing the ball. Panel metric. |
| Share of pressures that are counterpresses (`counterpress_pct`) | neutral | 100 x `counterpressures` / `pressures` | Style, not skill. At least 50 pressures (`minRateAttempts`). Panel metric. |
| Team's share of passes while on the pitch (`possession_share`) | neutral | 100 x sum(minutes x team pass share) / sum(minutes) over the matches the player played; support counts `possession_share_minutes` and `possession_minutes` | Context for the adjustment, not a skill. Panel metric. |
| Crosses (`crosses`) | higher | open-play `Pass` with `events.pass_cross`, completed or not | Injury clearances are not attempts. Volume, not quality. Panel metric. |
| Cross accuracy (`cross_accuracy_pct`) | higher | 100 x completed open-play crosses (`crosses_completed`) / `crosses` | At least 30 crosses (`minRateAttempts`). Panel metric. |
| Cut-backs (`cut_backs`) | higher | open-play `Pass` with `events.pass_cut_back`, completed or not | Most are also crosses. Panel metric. |
| Switches of play (`switches`) | higher | completed open-play `Pass` with `events.pass_switch` and no `pass_cross` | StatsBomb's flag: over 40 yards across the pitch. Panel metric. |
| Passes into the penalty area (`passes_into_box`) | higher | completed open-play `Pass` starting outside the box and ending in it (x >= 102, 18 <= y <= 62) | Crosses count; a missing start or end point never does. Panel metric. |
| Passes into the final third (`passes_into_final_third`) | higher | completed open-play `Pass` with x < 80 and `end_x` >= 80 | Not the team `final_third_passes`. Panel metric. |

### Panel metrics

Metrics added after the core set carry a `panel` in the catalog (`aerials`, `possession_adjusted`,
`chance_creation`, `pressing`, `crossing`). They are
computed, ranked and given reliability like any other metric, and the profile shows them in their
own card, but they are kept out of the highlights, the radar, the comparison, the key metrics, the
similarity vector and the roles, and the agent's `search_players` sort list. Adding one therefore
moves no figure, highlight, radar spoke, similarity score or role that was there before. Fourteen of
them have a shrinkage prior and an 80% interval. Aerials lost, possession-adjusted interceptions,
crosses and possession share have none (see "Shrinkage and intervals").

**Aerial duels.** An aerial duel has two sides in StatsBomb data. The loser's is a `Duel` of type
`Aerial Lost`; the winner's action carries `aerial_won: true` on its `Pass`, `Clearance`,
`Miscontrol` or `Shot` detail. On the full 2015/16 Premier League the two sides match one for one:
16,845 `aerial_won` flags (10,519 passes, 4,847 clearances, 909 shots, 570 miscontrols) against
16,845 `Aerial Lost` duels. The flag is kept as `events.aerial_won`: TRUE when set, FALSE on those
four types when absent, NULL on every other type.

**Possession adjustment.** A defender whose team keeps the ball has fewer chances to tackle or
intercept. Following StatsBomb, tackles won and interceptions are multiplied by
`2 / (1 + e^(-0.1 x (p - 50)))`, where `p` is the player's OWN team's possession in percent: 1 at
50%, about 1.64 at 65% (scaled up), about 0.36 at 35% (scaled down). Possession is the match screen's
definition, the team's share of the passes in the match (injury clearances and the shoot-out left
out). `p` is not the team's season average: it is each match's share weighted by the minutes the
player played in that match, so a player who only played the low-possession games is read as such.
The factor is per player-season, so the per-match adjusted counts add up to the season total. The
centre and slope are `TUNABLES.metrics.possessionAdjustment`.

**Chance creation.** Built from StatsBomb's `possession` number, which groups a match's events into
spells on the ball. A shot-creating action (FBref's definition) is one of the two shooting-team
actions directly before a shot in the same possession, of these kinds: a completed pass (live or
dead ball), a completed take-on, a foul won, an earlier shot (the shot before a rebound), or a
tackle or interception that won the ball. Carries and ball receipts are not actions here. One
action can create more than one shot (a pass before a shot and its rebound), and a player can be
credited twice for one shot. A goal-creating action is a shot-creating action whose shot scored.

xG chain gives every player who took part in a possession ending in a shot the possession's whole
non-penalty xG (all its shots, rebounds included), once per possession. Taking part means an
on-ball action: a pass, carry, take-on, shot, foul won, interception, recovery, duel, miscontrol,
clearance, block, goalkeeper action or being dispossessed. A ball receipt alone does not count, so
a player whose only event in the possession was receiving the ball is not in the chain.
xG buildup is the same sum over only the possessions where the player did something other than
take a shot, make the key pass of a shot or carry the ball, which is what credits the deep passers
xA cannot see. Key passes, assists and xA are shown beside these, unchanged.

Carries are left out of buildup on purpose. The original definition removes only shots and key
passes, but it was written before event data recorded carries. In StatsBomb data nearly every
shooter carries the ball between receiving it and shooting, and the key passer often does the same
before passing, so with carries counted those players would almost always earn buildup for their own
shot or key pass. Counting carries made 87% of all 2015/16 chain xG "buildup"; without them it is
79%. Carries still count as taking part for xG chain.

**Crossing and entry passes.** All six count open play only: a `Pass` whose `events.pass_type` is
not `Corner`, `Free Kick`, `Throw-in`, `Goal Kick` or `Kick Off` (no type, `Recovery` and
`Interception` are open play). Both the box and the final third include their edges, and an entry
must start outside the zone and be completed. Wyscout also counts open-play crosses only, and
requires entries to start outside the zone; it counts attempts where ScoutLens counts completed
ones.

On the 2015/16 Premier League (380 matches) there are 8,714 open-play crosses, 2,443 of them
completed (28.0%), 11.5 per team per match; 786 cut-backs (1.0 per team per match); 5,103 switches
(6.7); 5,976 passes into the box completed of 17,440 tried (7.9); and 22,909 into the final third
(30.1).

- StatsBomb's cross flag is on no corner (0 of 4,107) but is on 763 free kicks and 62 throw-ins,
  which the open-play rule drops.
- 1,293 corners carry the switch flag, and the same rule drops them. 555 completed open-play
  crosses carry it too: they are left out of `switches`.
- 666 open-play crosses (8%) end outside the box. They stay, because the flag is StatsBomb's
  judgement.
- 514 of all 788 flagged cut-backs are also crosses, so do not add the two.
- Split-half r between odd and even matches (`metric_reliability`): final third 0.88, box 0.79,
  switches 0.78, crosses 0.75, cut-backs 0.35, cross accuracy 0.09. Among players with 15 or more
  crosses in each half, accuracy still reaches only 0.21, and about 0 for full-backs. The last two
  metrics are mostly luck within one season, and a higher attempts bar would not fix it.
- `passes_into_final_third` is not the team `final_third_passes` behind field tilt, which counts
  every attempt that starts in the final third.

Every polarity has a one-line provenance in the catalog (`polarityProvenance`).

### Progressive pass and carry (Wyscout, in yards)

Gain = distance to the goal centre (120, 40) at the start minus at the end. A move is
progressive if the gain reaches the threshold for where it starts and ends (halves split at
x = 60): both in the own half 30 m, crossing halves 15 m, both in the opponent half 10 m. Metres
are converted to StatsBomb yards (x 1.0936: 32.8, 16.4 and 10.9 yd). Passes must be completed.
Carries are always completed. Backward moves have a negative gain and never count.
Tests: `progressive.test.ts` (15 cases including the exactly-30-yard and exactly-10-yard
non-progressive boundaries, the throw-in rule, a diagonal, missing coordinates).

**Throw-in rule.** The progressive rule does not read the pass subtype (`events.pass_type`,
under "Source fields kept for later metrics"). It takes a throw-in to be the first `Pass` of a
possession whose `play_pattern` is `From Throw In` (the pattern applies to the whole possession,
so later passes in it still count).

**Stored flag.** `events.is_progressive` is filled for every Pass and Carry from the same
_ev rule as the season metric (TRUE or FALSE; NULL for other types), so the profile pitch map and
the season total use one definition.

### Touches and the heatmap

`heatmap_bins` counts "touches" per player per comp_season on a 24 x 16 grid (5-yard bins,
x/y clamped so x = 120 and y = 80 fall in the last bin). A touch is an on-ball action with a
location: `Pass`, `Shot`, `Dribble`, `Miscontrol`, `Dispossessed`, `Clearance`, `Interception`,
`Ball Recovery`, `Block`, `Goal Keeper`. `Ball Receipt*` and `Carry` are left out because a
receive-carry-pass sequence is one touch and would otherwise be counted three times.
Test: `metrics.test.ts` (player_season and heatmap_bins).

## Speed on the ball

How quickly a player runs when he carries the ball. It is shown **only as a percentile**, with the number of runs it rests on and the size of the pool, never as a speed. It is not in the catalog: the API works it out from `events` the first time it is asked (`apps/api/src/ball-speed`, definition in `packages/shared/src/ball-speed.ts`), so adding it rebuilt nothing and changed no data version.

- **A run counted** is a `Carry` of at least 10 m (on a 105 x 68 m pitch) lasting at least 2 s. A carry has no duration of its own, so it lasts until the next event of the same match and period (by `idx`).
- **A player's figure** is the 75th percentile of the speeds of those runs, needing at least 20 of them. Split-half r is 0.64, 0.78 over a season.
- **Percentile**: the same mid-rank formula as above, within comp_season x position group, among players with a similarity profile and a figure; NULL under 20 of them. No goalkeepers.
- **Similar players**: one more dimension beside the noise-whitened vector: the figure's distance from the group's mean in units of its own noise (the half-to-half difference over the square root of two, halves by the player's own match number), so it counts for no more than it can be trusted. A player with no figure sits at 0. Goalkeepers, and a group that was not whitened, are scored as before.
- **Compare**: a row and a radar spoke when every player has a figure; a leader only between players of one position group.
- **What it cannot see**: runs without the ball, top speed, and how quick a player is when a defender never lets him carry it that far.
- **Whether it helps find a player again**: not clearly either way. Without goalkeepers recall@1 goes from 0.393 to 0.401 and recall@5 from 0.699 to 0.706, and both intervals include zero (`data/ml/reports/similarity/speed.md`, `python -m ml similarity speed`). It is in the score because pace is part of how a player plays, and the page says that it counts.

## Shrinkage and intervals

A raw per-90 over few minutes is mostly noise. `player_season_shrunk` holds, for every player with at least 300 minutes (the per-90 bar is 900), an empirical-Bayes estimate and an 80% interval for the per-90 and rate metrics that have a prior:

- Counts and sums (goals, xG, xT totals, tackles) are Gamma-Poisson, rates (pass completion, tackle, dribble, aerial and cross success, and the share of pressures that are counterpresses) are beta-binomial, and the signed metrics (xT added, goals prevented, shot placement) are Normal-Normal.
- The prior is fitted per metric and position group by marginal likelihood (`data/ml/ml/shrinkage`) and committed as `data/ml/exports/shrinkage/priors.json`; `data:build` only applies it, so it needs no Python.
- A Pearson dispersion per metric and group widens the interval for match-to-match clustering.
- `pct`, `pct_lo` and `pct_hi` read the shrunk value and the interval ends against the same raw percentile pool, so the interval can be drawn on a percentile bar.
- The raw per-90 and percentile columns are unchanged. A shrunk value is a second, labelled estimate.
- Out of sample (fit on odd matches, test on even) it removes 26.2% of squared error on average (95% CI 23.9% to 28.1%), and helps all 43 metrics that have a prior. New metrics that failed the check below are not in that average. The model card is `data/ml/reports/shrinkage/model_card.md`.
- A panel metric got a prior only if it passed a check fixed before any result, scored on the position groups it is ranked for: the 95% interval of the error removed had to be above 0, and 80% coverage between 75% and 90%. The older metrics were not re-judged; goalkeeper actions, shot placement and xT added would miss that bar and keep their intervals.
- No interval: aerials lost, possession-adjusted interceptions and crosses (the check did not show that shrinking beats the raw rate), possession share (it describes the matches played, not a skill, and its attempts are minutes), and VAEP per 90 and its parts (a sum of signed values, which needs its own family and check).
- No interval in some positions: cross accuracy for full-backs, goal-creating actions for strikers, and assists for both. This was decided after seeing the results. All three metrics passed the check, but the fit found little spread between players in those positions, so everyone got a similar narrow range and most players' own published figure fell outside it. Assists for strikers is the mildest case. The check cannot see this, because the held-out matches are far noisier than the range.
- Players under 900 minutes show only these estimates, flagged as estimates. The Squad lab range is the 80% posterior predictive interval built from the same rows.

## Team metrics

Implementation: SQL in `data/pipeline/src/transforms/team/sql.ts` plus the exact xPts
convolution in `probability.ts` and the bridge in `packages/shared/src/gd-bridge.ts`, run by `applyTeamMetrics` after
the player metrics (position strength reads player percentiles). Tests:
`data/pipeline/src/transforms/team/*.test.ts` over hand-placed events; every expected number
is counted on paper. Thresholds are in `TUNABLES.team`. Tables: `team_match` (one row per team
per scored match), `team_season`, `position_strength`, plus `shot_origin`, `team_set_piece` and
`team_set_piece_taker` (see "Set pieces" below). Only playing periods count (a shoot-out
is not a match event). Goals and points come from the recorded score, not from re-counting
shots; `data:check` warns if the two disagree.

Every season ratio is **sum(numerator) / sum(denominator)** over the matches, never a mean of
per-match ratios, so the component columns (`ppda_passes`, `ppda_actions`,
`final_third_passes`, `fwd_gain`, ...) are stored on `team_match`. xG-, xT- and xPts-derived
columns are NULL (not 0) when the model was not applied.

| Metric | Definition | Edge cases | Test |
|---|---|---|---|
| Points | 3 / 1 / 0 from the recorded score. | A match with no recorded score has no row. | `team-metrics.test.ts` (points), `data:check` (3 per decisive match, 2 per draw) |
| Own goals | `own_goals_for` = `Own Goal For` events credited to the team; `own_goals_against` = the opponent's `own_goals_for`. Both are inside gf/ga. | | `team-metrics.test.ts` (own goals both ways) |
| xG for / against | Sum of shot xG (penalties included) by the team / by its opponent. | Shoot-out kicks excluded. | `team-metrics.test.ts` (xG) |
| PPDA | Opponent passes with x <= 72 in THEIR frame / (tackles + interceptions + fouls committed + challenges) by the pressing team in the same zone. The zone in the presser's frame is x >= 120 - 72 = 48 (the flip: trap 1). A tackle is a Duel with an outcome (aerials have none); a challenge is StatsBomb's Dribbled Past. Injury-clearance passes are not attempts. Lower = more intense press. | 0 defensive actions in the zone: NULL. Not flipping makes a team's pressing look like it is in its own half. | `team-metrics.test.ts` (PPDA, with own-half actions that an unflipped zone would count) |
| Field tilt | Team final-third passes (x >= 80 in the passer's frame) / both teams' final-third passes. Every pass attempt counts, set pieces included. | No final-third passes by either team: NULL. | `team-metrics.test.ts` (field tilt) |
| Directness | Sum of forward x-gain (end x minus start x, floored at 0) / sum of path length, over open-play completed passes and carries. Open play excludes the dead-ball play patterns in `TUNABLES.team.setPiecePlayPatterns`. | No moves: NULL. Backward moves add length but no gain. | `team-metrics.test.ts` (directness) |
| Chance quality | npxG / non-penalty shots. | 0 non-penalty shots: NULL. | `team-metrics.test.ts` (chance quality) |
| xT for | Sum of `events.xt_added` over the team's passes and carries. | xT grid not applied: NULL. | `team-metrics.test.ts` |
| xPts | **Exact Poisson-binomial.** Each shot is an independent Bernoulli(xG), so a team's goals are Poisson-binomial; the two teams are independent given their shots. P(win/draw/loss) from the joint, xPts = 3 P(win) + P(draw). Own goals credited to a team are a certain extra goal for it (they are not chance-driven by its shots). | No shots: all mass on 0 goals. | `probability.test.ts` (1 shot v 1 shot: 1.34 and 1.04; own-goal shift), `team-metrics.test.ts` |
| xPts (Poisson on total) | Comparison only (`xpts_poisson`): each team's goals ~ Poisson(sum xG + own goals), tail above `poissonMaxGoals` folded into one bucket. The exact value is the headline. | Treats many small chances like few big ones, so it fattens the tails. | `probability.test.ts` |
| GD bridge | xGD, then + finishing (GF - OGF - xGF), then + goalkeeping and opposition finishing (xGA - (GA - OGA)), then + net own goals (OGF - OGA), equals GD. Computed from the `team_season` row by `gdBridge`; the xG terms cancel in pairs so it closes identically. | Closes up to float noise below 1e-9. | `gd-bridge.test.ts` (hand case and 500-case seeded property test), `team-metrics.test.ts`, `data:check` |
| High turnovers | Open-play possessions the team started within 40 m of the opponent's goal (`TUNABLES.team.highTurnoverMetres`; x >= 120 - 40 x 1.0936 = 76.26 yards in the team's frame), and how many of them ended in a shot by the team (`high_turnover_shots`). A possession belongs to `events.possession_team_id` (StatsBomb's `possession_team`), and where it starts is its first event by that team with a location. Open play is the `Regular Play` and `From Counter` play patterns (`highTurnoverPlayPatterns`); every other pattern starts from a restart or the keeper. Season totals; the league rank is per match played, 1 = most. | Shoot-out events excluded. A possession that starts on the line but was won further back (a recovery at x 70 carried to x 80) is not one: only the start counts. | `high-turnovers.test.ts` (a hand-counted match with a pressure by the other team inside the possession, the line edge, a throw-in, a missing location and the tunable) |
| League ranks | `rank()` within the comp_season: 1 = highest value, except xG against and PPDA where 1 = lowest (best defence, most intense press). Ties share a rank. NULL when the value is NULL. | | `team-metrics.test.ts` (ranks) |
| Position strength | Per team and position group: the minutes-weighted mean of each player's score. For CB and DM_CM the score is the player's own [position rating](#position-ratings); for every other group, and in a build without ratings, it is the player's mean key-metric percentile (polarity-adjusted, so high = good). Weights are minutes for that team. Players with no score carry no weight. | `minutes` counts only weighted players. Under `minGroupMinutes` (450) the score is NULL and the row is kept so a screen can say why. Groups with no key metric get no row. | `team-metrics.test.ts` (weighting, bar at 449 and 450) |

Team-level limits: PPDA and field tilt are match-level in the actor's frame and ignore score
state; xPts ignores the correlation between a team's own shots (a chain of rebounds is not
independent); a red card is not modelled.

### Set pieces

Implementation: `data/pipeline/src/transforms/team/set-pieces.ts`, run by `applyTeamMetrics`.
Tests: `set-pieces.test.ts` over hand-placed events. Thresholds are the `setPiece*` entries of
`TUNABLES.team`. Only scored matches and playing periods count.

**When a set piece ends.** StatsBomb's `play_pattern` labels a whole possession, so a shot long
after a corner still reads "From Corner". Here a shot belongs to a set piece only if it comes
**20 seconds or less** after the team's own restart, in the same possession. The restart is the
latest corner, free-kick or throw-in pass, or direct free-kick or corner shot, before the shot;
a later restart that does not qualify (a short throw, say) replaces an earlier one.

The signal used to pick the window was centre-backs, who shoot mostly when they have gone up for
a set piece (1% of open-play shots). Share of shots by centre-backs, Premier League 2015/16:

| Seconds after the restart | 0 to 5 | 5 to 10 | 10 to 15 | 15 to 20 | 20 to 30 | 30 to 45 |
|---|---|---|---|---|---|---|
| Corner | 39% | 19% | 18% | 21% | 9% | 3% |
| Free kick | 27% | 12% | 10% | 6% | 3% | 1% |

- Counting the whole possession would give 1,668 corner shots instead of 1,535.
- An action limit gives a similar but blurrier line (centre-backs still take 18% of shots after 5
  passes), and seconds are easier to explain.
- The choice is not fragile: with 15 or 25 seconds no team moves more than 2 places on set-piece
  xG, with 10 or 30 seconds no more than 4.
- Only about 20 shots came within 20 seconds of a corner but in a later possession, so staying
  inside the possession loses very little.
- **The 20 seconds were chosen after looking at this season's league-wide timing.** It has not
  been checked on another season.

**Types.** The first rule that fits wins: penalty, direct free kick, direct corner, then the
latest restart within the window, otherwise open play.

| Type | Rule | Shots | Goals | xG |
|---|---|---|---|---|
| Corners | Within 20 s of the corner, plus a direct corner | 1,535 | 136 | 155.8 |
| Free kicks | Played as a pass from the opponent's half (x >= 60), within 20 s; includes rebounds from a direct attempt | 768 | 69 | 82.0 |
| Direct free kicks | The shot itself | 401 | 25 | 17.6 |
| Long throws | Thrown from the final third (x >= 80) into the penalty area (x >= 102, y 18 to 62), within 20 s | 99 | 7 | 11.4 |
| **Set pieces** | **The four above** | **2,803** | **237** | **266.7** |
| Penalties | The kick only; a rebound is open play | 91 | 74 | 71.6 |
| Open play | Everything else, including the other team's shots in a restart's possession | 7,014 | 677 | 656.7 |
| Own goals | Credited to no type | | 38 | |

Goals add up to 1,026 and xG to 995.0, the league totals. Open play plus set pieces equals the
non-penalty shots and npxG. `data:check` verifies, per team and for both sides, that the types add
up to the xG, that the non-penalty types match `team_match`, that goals plus own goals equal the
score (a warning, like the goals check), and that the league's "for" equals its "against".

- **Penalties are separate:** they are not a routine a team builds.
- **Direct free kicks are a line of their own inside set pieces.** They depend on one kicker and
  are worth 0.04 xG each, against 0.11 for a delivered free kick.
- **Free kicks from a team's own half are open play:** centre-backs take about 2% of the shots
  that follow them.
- **Of the throw-ins only long throws into the box count.** After other throw-ins shots look like
  open play (centre-backs 1 to 3%); after a throw into the box centre-backs take about 10%.
  Counting every final-third throw would add about 536 ordinary open-play shots. The cost is
  small numbers: about 5 shots per team.
- **Restarts taken** count corners (direct ones included), opponent-half free kicks played as a
  pass, throws into the box and direct free-kick shots. A rebound from a direct attempt is a
  free-kick shot with no free kick counted for it.

**Takers** (`team_set_piece_taker`) are who took the restart. The shots, goals and xG beside them
are what followed their corners, free kicks and long throws; their direct free-kick shots are
counted apart.

**Ranks** are per match played, 1 = most for and fewest against, ties sharing a rank. Only shots
and xG of all set pieces and of corners are ranked; goals and the other types show plain counts.
Each rank has a **likely range**: the team's matches (and every other team's) are redrawn with
replacement 2,000 times with a fixed seed, the league is ranked each time, and the range is the
middle 80% of those ranks, widened if needed to hold the observed rank. Ranges are often about 10
places wide out of 20.

**Why goals are never ranked.** Each team's 38 matches were split in half at random 300 times to
see whether the halves agree, and the agreement stepped up to a full season with Spearman-Brown
(1 is perfect, 0 is pure luck; open-play xG scores 0.88):

| All set pieces | For | Against |
|---|---|---|
| Shots | 0.67 | 0.43 |
| xG | 0.54 | 0.15 |
| Goals | 0.12 | 0.03 |

Corners, measured the same way:

| Corners | For | Against |
|---|---|---|
| Shots | 0.69 | 0.35 |
| xG | 0.52 | 0.21 |
| Goals | 0.15 | 0.30 |

Goals are shown beside the range the chances would normally give (`goals_lo`, `goals_hi`: the
middle 80% of the exact Poisson-binomial distribution used for xPts). In a trial 37 of 40 team
totals fell inside their range. The whole league scored 237 set-piece goals from 266.7 xG, and
StatsBomb's own xG was also above the goals for corners, so a team slightly under its xG is normal.

**Not the same as the "set-piece share" in Style of play.** That figure
(`set_piece_xg_share`) is unchanged: it is the share of non-penalty xG from possessions that
StatsBomb labels `From Corner` or `From Free Kick`, however long after the restart and from
anywhere on the pitch, without long throws. The two rank teams up to 9 places apart.

Set-piece limits:

- A penalty won from a corner counts as a penalty, not a corner.
- Own goals after a set piece are not credited to the set piece.
- "Targets" means who shoots. The data cannot show who was aimed at but never reached the ball.
- 20 teams is a small sample, so the reliability figures are themselves rough.

## ScoutLens match rating

A transparent 0 to 10 score for one player in one match (`GET /matches/:id/stats`, computed in
`packages/shared/src/match-rating.ts`). It is a design choice, not a fitted model: the weights are in
`TUNABLES.match.rating` and have not been calibrated against results or any other rating.

- **Start at 6.0**, then add the points below. The result is clamped to 3 to 10.
- **No rating under 10 minutes played** (the value is null and the parts list is empty).
- **Components**, each a count for that match multiplied by a weight for the player's position
  group (GK, CB, FB, DM_CM, AM_W, ST; a player with no group uses the DM_CM weights):
  goals, xG (chance quality), assists, xA, xT added by passes and carries, won tackles plus won
  interceptions, and turnovers (dispossessed plus miscontrols, a negative weight).
- **Cards**: -0.5 per yellow, -2 per red. A second yellow counts as a yellow and a red, so a
  player sent off for two bookings loses 0.5 + 0.5 + 2 when both yellows are recorded.
- **`rating_parts`** lists the starting point and every non-zero component in hundredths of a
  point, so the parts add up to the rating exactly. When the clamp changes the total, a final
  part "Kept within the 3 to 10 range" carries the difference.
- **Reading it**: a quiet error-free game sits near 6. It rewards what the event data records;
  it cannot see positioning, off-ball work or goalkeeper saves, so a goalkeeper's rating moves
  little and should not be compared with an outfield player's.

Match stats follow the season definitions: progressive passes read the stored
`events.is_progressive`, touches use the same action list as the heatmap, and penalty shoot-out
events are left out. Team possession is the share of the two sides' passes (the data has no
ball-in-play clock). A big chance is a shot with xG at or above `TUNABLES.match.bigChanceXg`
(0.3). Yellow and red cards come from `events.card`.

## Players at each shot

`shot_player` keeps the StatsBomb freeze frame of every shot: one row per player on the pitch
in the frame, with position, teammate or opponent, and whether he is the goalkeeper. The shooter
is not in it (his position is on the shot). Coordinates are in the shooting team's frame, the
same as `shots.x` and `shots.y`. A shot without a frame has no rows, and shoot-out kicks are
not stored. Positions are known at the moment of the shot only: the data says nothing about where
players were before or after.

## Match moments

`GET /matches/:id/moments` lists a match's key attacks and tells each one step by step. It is
worked out from the events when asked, not stored. The limits are in `TUNABLES.replay.moments`.

A moment is one attack by one team in one possession, up to its goal, or else its highest-xG
shot (the earliest on a tie). The penalty shoot-out is left out. It is listed when it is a goal
(own goals included), a big chance (`match.bigChanceXg`), a counter-attack or a high ball win.

**Where a move starts.** At the team's last restart in that possession (corner, free kick,
throw-in, goal kick, kick-off, or a penalty or direct free kick itself), else at its first
touch. An aerial duel lost and a keeper's "shot faced" or "goal conceded" are not touches.

**Label.** The first rule that fits:

1. Penalty, direct free kick, corner, free kick or long throw, from `shot_origin` (see "Set
   pieces"). Own goals are not in it: they count as a corner, or a free kick from the opponent's
   half, when that restart started the move within `team.setPieceWindowSeconds`.
2. Counter-attack: the data's "From Counter", or a start in the own half with the shot within
   15 seconds.
3. High win: a start `team.highTurnoverMetres` or less from the goal line attacked, with the
   shot within 15 seconds.
4. Build-up: 10 completed passes or more.
5. Open play.

A move that starts from a restart is never a counter-attack or a high win.

**Penalties.** The foul is the opponent's last "Foul Committed" within 40 events before the
kick. Steps, time, passes, metres and the start describe the attack before the foul; the kick
follows as the last step. A handball has no player fouled.

**Who lost the ball.** Only for a ball won in open play: the opponent's last touch before the
start, at most 10 events back, when it is a failed pass or dribble, a miscontrol, a
dispossession or a shot. Otherwise nobody is named.

Each step is one player's part. Coordinates are in the attacking team's frame. A moment says
what happened in order; it does not claim that any action caused the goal. "Best pass" is the
pass that added the most expected threat (xT).

**Season counts (PL 2015/16, 380 matches).** About 2,400 moments; 2 matches have none. Counted
once each, in this order: 1,026 goals, 309 more big chances, about 820 more counter-attacks and
257 more high wins. 393 of the goals are open play. All 91 penalties have their foul.

The 15-second counter-attack limit was set after looking at this season, because the data's own
label misses clear counters such as Vardy's goal against Manchester United.

## Source fields kept for later metrics

Most of these are not read by a published metric yet; the ones that are say which. They are
nullable, and NULL means "not recorded or not applicable", never a default, except the two flags
that StatsBomb sends only when true (`counterpress`, and the pass flags on a pass).

- `events.pass_type`, `pass_height`, `pass_technique`, `pass_cross`, `pass_cut_back`,
  `pass_switch`: the pass subtype. The three flags are StatsBomb's present-only-when-true
  fields, so they are `false` on a pass and NULL on every other event. `pass_type` (the open-play
  rule) and the three flags are read by the crossing metrics, and `pass_cross` by VAEP too.
- `events.gk_type`: the `Goal Keeper` event subtype (collected, shot saved, goal conceded...).
- `events.duel_type`: `Tackle` or `Aerial Lost` (read by `tackles` and `aerials_lost`).
- `events.aerial_won`: the winner's side of an aerial duel (read by `aerials_won`).
- `events.counterpress`: StatsBomb's present-only-when-true counterpress flag, `false` when
  absent (read by `counterpressures`). In 2015/16 it sits on 42,324 events: 24,224 pressures,
  the rest duels, interceptions, fouls, blocks, passes and 50/50s.
- `events.possession_team_id`: the team in possession (read by high turnovers).
- `shots.end_z`: the height at which the shot crossed the goal line. NULL when the end
  location is 2D (a blocked shot, for example).
- `players.height_cm`, `preferred_foot` (`left`, `right`, `both`) and `nationality`: from
  Wikidata, only for players whose QID matched, and NULL where Wikidata holds conflicting
  values. They are applied from the same state file as ages, on every rebuild.

## Known limits (honest list)

- **Tackles vs aerials.** The `Duel` subtype is kept as `events.duel_type` (`Tackle` or
  `Aerial Lost`), and `tackles` counts `duel_type = 'Tackle'`. Where `duel_type` is NULL (a
  provider without it) the count falls back to "a `Duel` with a non-NULL outcome", because in
  StatsBomb only a tackle carries an outcome. `tackles_won` still reads the outcome. Aerial
  duels are published as their own panel: an earlier version of this list said aerials won
  were not derivable, which was wrong (see "Aerial duels" above).
- **Goalkeeper shot-stopping** is `gk_goals_prevented` (post-shot xG faced minus goals
  conceded). It is a few dozen on-target shots per keeper-season, so it is noisy; the
  shrinkage work puts an interval on it. Save percentage is not computed. `end_z` is in pitch
  yards (verified against the raw data: the highest goal is 2.50, the goal is 2.67 high).
- **Penalty takers and own goals**: penalties are excluded from np_* metrics; own goals are
  not credited to anyone.
- **Percentiles are polarity-adjusted**: do not flip them again in the UI.
