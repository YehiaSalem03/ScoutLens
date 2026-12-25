# Do player types pick better? The rules

Status: **not run.** Approved on 25 December 2026, before any new league was downloaded, then put aside the same day (see "Changes"). Later changes go under "Changes", dated, saying whether results had been seen.

## 1. The question

ScoutLens can rank the players of a position on one equal average, or within player types and then take the best of each type. Does the second way pick better players than the first, in leagues ScoutLens has never seen?

The Premier League cannot answer this. How its 2015/16 season ended is known, and so is where some of its players rank under the types. It proves nothing about this rule.

## 2. Data and freeze

- La Liga 2015/16 (`comp_season` `11_27`), Serie A 2015/16 (`12_27`) and Ligue 1 2015/16 (`7_27`), StatsBomb open data. The pipeline scope is `types_test_1516`. No command uses it by default.
- The seasons hold 380, 380 and 377 matches. Three Ligue 1 matches do not exist upstream. Any other count stops the test.
- **Before:** `match_date < 2016-01-01`. **After:** `match_date >= 2016-01-01`.
- Every pick and every baseline uses the frozen build, where models, position groups and percentiles come from "before" matches only.
- xG, xGOT, xT and VAEP are fitted again on the "before" matches of the three leagues together, with the methods and settings the app ships. No new model selection. Priors, similarity and roles are not fitted: no pick, baseline or outcome uses them.
- The number of "before" matches and the pool sizes of each league are counted and committed, without names, before anything is scored. A pool of an outfield position under 20 players stops the test.

| Setting | App | Frozen |
|---|---|---|
| `metrics.minMinutesLeague` | 900 | **450** |
| `metrics.minPoolSize` | 20 | 20 |
| `metrics.minRateAttempts` | 200 passes, 40 passes under pressure, 20 tackles, 20 aerial duels, 20 dribbles | same |

## 3. Who is eligible

The unit is **a player in a league** (`comp_season` and `player_id`), everywhere: pools, picks, peers, outcomes and resamples. A player with minutes in two leagues is two units. Minutes after the freeze count only in the same league, so leaving the league counts as "barely played".

A unit is eligible with at least 450 minutes before the freeze in that league, over all its clubs there. The position group is the one with most minutes before the freeze in that league. It stays fixed, even if the position changes later. The club is the one with most minutes before the freeze (ties: the lower `team_id`).

Five outfield groups are picked from: CB, FB, DM_CM, AM_W and ST. Goalkeepers keep the equal average in the app and are not part of this test.

## 4. Percentiles

For each metric, the app's percentile within the league and position group, among eligible players: (players below + half of ties, including the player) / pool x 100, high always good. Where fewer is better, the ranking is reversed. Count metrics use per 90; success rates use the percentage.

A success rate with too few attempts (section 2) has no percentile. A pool under 20 gives no percentile.

## 5. The equal average, the rule types are compared with

1. **Score.** The plain average of the player's percentiles on these key metrics:

| Group | Key metrics |
|---|---|
| CB | `progressive_passes`, `pass_completion_pct`, `tackle_win_pct`, `interceptions` |
| FB | `xa`, `progressive_passes`, `progressive_carries`, `tackles_won`, `interceptions` |
| DM_CM | `progressive_passes`, `pass_completion_pct`, `xt_added`, `tackles_won`, `interceptions` |
| AM_W | `npxg`, `xa`, `key_passes`, `dribbles_completed`, `progressive_carries` |
| ST | `np_goals`, `np_shots`, `npxg`, `xa`, `box_touches` |

2. **Missing rates.** A player short of the attempts for a rate is averaged over the rest.
3. **Order.** Score (rounded to 6 decimals) descending, then minutes descending, then `player_id` ascending.
4. **Picks.** The top **5** in each league and group. No limit per club, no filter for age, price or fame.

## 6. The types and the shortlist rule

Weights run from 1 (nice to have) to 3 (defines the type). A floor is a lowest percentile. The seven types without "new" were in the app before this question was asked, and are unchanged. The seven new ones are football judgement, not fitted to any result. Goals and expected goals leave out penalties. Within a position the types run in the order below.

| Group | Type | Weights | Floors |
|---|---|---|---|
| CB | `ball-playing-centre-back` | `progressive_passes` 3, `pass_completion_under_pressure_pct` 2, `pass_completion_pct` 2, `interceptions` 1 | `pass_completion_pct` 40 |
| CB | `aerial-stopper` (new) | `aerial_win_pct` 3, `aerials_won` 2, `blocks` 2, `tackle_win_pct` 1, `dribbled_past` 1 | none |
| FB | `creative-full-back` | `xa` 3, `key_passes` 2, `progressive_carries` 2, `progressive_passes` 1, `dribbles_completed` 1 | `progressive_carries` 40 |
| FB | `defend-first-full-back` (new) | `tackles_won` 3, `interceptions` 2, `tackle_win_pct` 2, `dribbled_past` 1, `blocks` 1 | none |
| DM_CM | `press-resistant-midfielder` | `pass_completion_under_pressure_pct` 3, `dispossessed` 2, `miscontrols` 1, `progressive_passes` 2 | `pass_completion_under_pressure_pct` 40 |
| DM_CM | `ball-winning-midfielder` | `tackles_won` 3, `interceptions` 2, `ball_recoveries` 2, `tackle_win_pct` 1, `fouls_committed` 1 | `tackles_won` 40 |
| DM_CM | `deep-playmaker` (new) | `progressive_passes` 3, `passes_into_final_third` 2, `xt_added` 2, `switches` 1, `pass_completion_pct` 1 | none |
| DM_CM | `chance-creating-midfielder` (new) | `xa` 3, `key_passes` 2, `passes_into_box` 2, `progressive_carries` 1 | none |
| AM_W | `ball-carrying-winger` | `progressive_carries` 3, `dribbles_completed` 3, `dribble_success_pct` 2, `box_touches` 1 | `progressive_carries` 60 |
| AM_W | `chance-creating-attacker` (new) | `xa` 3, `key_passes` 3, `passes_into_box` 2, `xt_added` 1 | none |
| AM_W | `goal-scoring-attacker` (new) | `npxg` 3, `np_goals` 2, `box_touches` 2, `np_shots` 1 | none |
| ST | `poacher` | `np_goals` 3, `npxg` 3, `box_touches` 2, `np_shots` 1 | `box_touches` 50 |
| ST | `pressing-forward` | `pressures` 3, `npxg` 2, `np_goals` 1, `fouls_won` 1, `dispossessed` 1 | `pressures` 60 |
| ST | `creative-striker` (new) | `xa` 3, `key_passes` 2, `npxg` 2, `passes_into_box` 1 | none |

The rule, `shortlistByType` in `packages/shared/src/type-shortlist.ts`:

1. For each type of the position, score every eligible player: the weighted average of the percentiles the player has. A floor that is missed, or a floored measure that is missing, leaves the player out of that type.
2. Rank the players within each type: score, then minutes (both descending), then `player_id` ascending.
3. Order players by their best place in any type. Ties go to the higher score, then more minutes, then the lower `player_id`. A player with the same place and score in two types is shown under the type listed first.
4. Take the top **5** in each league and group, **75 picks** in all, each with the type that put the player there.

This takes the best of each type before the second best of any, so no type can fill the list. A type's own minutes bar in the app is not applied: the 450 minutes of section 3 is. The scorer is a second copy of this rule in Python, and rounds a type score to 6 decimals before ordering; tests compare the two.

## 7. The baselines

Each picks 5 per league and outfield group from the same eligible players, before the freeze, and is scored the same way. Ties go to more minutes, then lower `player_id`.

1. **The equal average** (section 5).
2. **Goals plus assists:** total goals (penalties included) plus total assists.
3. **Most minutes:** total minutes.
4. **Random:** the same number of picks drawn from each league and group without replacement, worked out exactly: one hypergeometric per league and position, 15 in all, convolved. Nothing is simulated.

The expected hits of random picks, their 95% range and the hits needed to get under 5% are computed from the actual counts.

## 8. The outcome

- **Measure:** VAEP per 90 after the freeze = 90 x sum of `vaep` / sum of minutes in that league, rounded to 6 decimals. It comes from a second build over all matches of the three leagues, built the same way as the frozen one, with its own VAEP in its own folder. VAEP values every action by how it changes the chance of scoring and conceding. The yardstick may know the whole season; the picks may not.
- **Peers:** eligible players of the same league and frozen position group with at least 450 minutes after the freeze.
- **Hit:** a percentile among those peers of **67 or more**, with the formula in section 4.
- **Barely played:** a pick with under 450 minutes after the freeze is **not a hit** and stays in the count. The rate without such picks is shown second, never as the headline.

## 9. Uncertainty

- **Against random:** the exact chance that random picks score at least as many hits.
- **Hit rates, and differences between types and each of the equal average, goals plus assists and most minutes:** 95% intervals from 10,000 bootstrap resamples, seed 20160101, percentile method. Whole **clubs** are resampled with replacement **within each league**, and every rule is scored on the same resamples. One row per eligible outfield unit, sorted by `comp_season` then `player_id`; the figure is hits among picks / picks.

## 10. The verdict

**Types pass only if all three hold:**

1. the chance of random doing as well is under 5%;
2. they have strictly more hits than the equal average;
3. they have strictly more hits than goals plus assists.

If they pass but the difference interval against the equal average or against goals plus assists includes zero, we say "ahead, not proven" for that baseline. Most minutes is reported and is not a condition.

The verdict uses VAEP. Nothing in section 11 can change it.

## 11. Also reported, never part of the verdict

- **VAEP without shots** (`vaep` minus `vaep_shot`): every figure again.
- **Results by league and by type.**
- **The rate with barely-played picks removed.**
- **Did the job last?** Whether each pick was still in the top third for the pick's type after the freeze:
  - The type score is recomputed from matches after the freeze, on percentiles among the same league and position peers with 450+ minutes after. The attempt bars and the 20-player pool apply. Floors do not: they decide who is listed, not how well a job is done.
  - Top third means the 67th percentile or higher of that type's score among the peers who can be scored.
  - A barely played pick counts as no, and so does a pick that cannot be scored.
  - The same share is given for all eligible players as the comparison, each under the type the shortlist rule would show them with. A player no type lists is left out of that share.
  - It is an easier test than the verdict, because it uses the same measures as the pick.
- **The Premier League illustration.** Vardy, Kanté and Mahrez under the new rule, from the Premier League frozen build of the first case study. It is a separate command, run last, and its output says "the answer was already known".

## 12. What the result changes

| Result | Suggested targets show first | What we may say |
|---|---|---|
| Pass | The mix of types | "Picked better than the equal average in three unseen leagues", plus "not proven" if that applies |
| Fail | The equal average, as today | "Types are a way to search, not shown to be better" |

A scout can choose a type on the team page in both cases. A failed test is written up too, and the weights are not changed to try again on the same leagues.

## 13. Known weaknesses

- **VAEP hardly sees ball-winning.** It mostly rewards attacking play, so picking more ball-winners and stoppers may cost hits. It is kept because changing the yardstick at the same time as the rule would make a pass meaningless.
- **Half a season is noisy.** A figure from 450 minutes can be luck, and so can the outcome.
- **The same season as the first study.** These are other leagues, but not another year.
- **Written by people who know football in 2015/16**, and by an AI model that does too. Famous names in these leagues are known. Fixing the weights before looking limits this and does not remove it.
- **The app's metrics were chosen on Premier League data**, on the full season. Refitting removes leaked values, not leaked choices.
- **Ligue 1 lacks 3 matches.**
- **The weights are judgement**, not fitted. A different set could do better or worse.
- **Team effects.** Good teams lift both the picks and VAEP. Club resampling widens the intervals; it does not remove the bias.

## 14. What was seen before approval

Vardy's and Kanté's full-season places under the existing types, and their first-half figures, all from the Premier League. Nothing about the three test leagues.

No table of real players' figures is committed (ADR 0007).

## Changes

### 25 December 2026: The test was put aside before it ran

The author chose not to download three more leagues for a demo that shows one. The download was stopped part way and deleted. No match, player or result from those leagues was looked at, so the test can still be run later under these rules.

Because it was not run, the types have not passed. Section 12 applies as for a fail: suggested targets keep the equal average first, and types are described as a way to search.

The Premier League was scored instead, knowing its answer. Types had 15 hits from 25 picks. The equal average and goals plus assists had 13 each, and random picks average 6.8. The difference of 2 hits is well inside its interval (-16 to +36 points). Without the value of shots, types had 11, the equal average 10 and goals plus assists 15. Kanté was on the list, as the top ball-winning midfielder. Mahrez, whom the equal average ranked first, was not, and neither was Vardy. This is a description, not evidence that types pick better.
