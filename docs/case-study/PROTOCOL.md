# Would ScoutLens have found them? The rules

Status: approved on 22 December 2026, before any result was produced. Later changes go under "Changes", dated, saying whether results had been seen.

## 1. The question

On 1 January 2016, using only matches already played, would ScoutLens have put N'Golo Kanté, Riyad Mahrez and Jamie Vardy on a shortlist? And is that shortlist any good in general? The three names tell the story. The hit rate over every pick is the evidence.

## 2. Data and freeze

- Premier League 2015/16 (`comp_season` `2_27`), StatsBomb open data.
- **Before:** `match_date < 2016-01-01`, 190 matches (8 August to 30 December 2015).
- **After:** `match_date >= 2016-01-01`, 190 matches (2 January to 17 May 2016).
- Every pick and every baseline uses the frozen build, where models, position groups and percentiles come from "before" matches only.
- Models are refitted with the same method and settings the app ships. No new model selection.

Frozen build settings:

| Setting | App | Frozen |
|---|---|---|
| `metrics.minMinutesLeague` | 900 | **450** |
| Similarity `min_half_minutes` | 450 | **225** |
| `metrics.minPoolSize` | 20 | 20 |
| `metrics.minRateAttempts` | 200 passes, 20 tackles | same |
| Everything else | | same |

## 3. Who is eligible

A player with at least 450 minutes before the freeze, over all clubs. The position group is the one with most minutes before the freeze (the app's rule, `INSERT_PLAYER_SEASON_SQL`). It stays fixed, even if the player changes position later.

| Group | 450 min (used) | 900 min | Of the 450 pool, 450+ min after |
|---|---|---|---|
| GK | 24 | 20 | 18 |
| CB | 59 | 45 | 53 |
| FB | 56 | 41 | 42 |
| DM_CM | 64 | 47 | 53 |
| AM_W | 75 | 48 | 62 |
| ST | 39 | 24 | 34 |

Why 450: it asks for the same share of the available minutes as 900 does over a season. The cost is noisier figures, so more lucky players near the top. At 900, one goalkeeper fewer would leave that position with no percentiles.

## 4. The pick rule

1. **Percentiles.** For each key metric, the app's percentile within the position group: (players below + half of ties, including the player) / pool x 100, high always good. Count metrics use per 90; rates use the percentage.
2. **Score.** The plain average of the player's percentiles on these key metrics (`keyFor` in `packages/shared/src/metrics-catalog.ts`):

| Group | Key metrics |
|---|---|
| GK | `progressive_passes`, `pass_completion_pct`, `gk_goals_prevented` |
| CB | `progressive_passes`, `pass_completion_pct`, `tackle_win_pct`, `interceptions` |
| FB | `xa`, `progressive_passes`, `progressive_carries`, `tackles_won`, `interceptions` |
| DM_CM | `progressive_passes`, `pass_completion_pct`, `xt_added`, `tackles_won`, `interceptions` |
| AM_W | `npxg`, `xa`, `key_passes`, `dribbles_completed`, `progressive_carries` |
| ST | `np_goals`, `np_shots`, `npxg`, `xa`, `box_touches` |

3. **Missing rates.** A player short of the attempts for a rate is averaged over the rest, as the app does. This matters for centre-backs: 28 of 59 have the 20 tackles.
4. **Order.** Score (rounded to 6 decimals) descending, then minutes descending, then `player_id` ascending.
5. **Picks.** The top **5** in each group. No limit per club, no filter for age, price or fame.

This is the app's `targets()` query with no club excluded, the frozen minutes bar and a limit of 5. This table wins if the catalog changes later. No key metric comes from Phases 2 or 8, and shrinkage priors play no part.

The 25 outfield picks are scored. The 5 goalkeepers are listed with their second-half goals prevented, labelled as the pick rule's own metric, and never counted.

## 5. The outcome

- **Measure:** VAEP per 90 after the freeze = 90 x sum of `vaep` / sum of minutes, from `player_match_metric` and `player_match` in the normal full-season build, rounded to 6 decimals. VAEP values every action by how it changes the chance of scoring and conceding. It is not a key metric for any group. The yardstick may know the whole season; the picks may not.
- **Peers:** players eligible in section 3, in the same frozen group, with at least 450 minutes after the freeze.
- **Hit:** a percentile among those peers of **67 or more**, using the formula in section 4. This is the app's cut for a "strong" position (`teamView.strongPositionPercentile`).
- **Barely played:** a pick with under 450 minutes after the freeze is **not a hit** and stays in the count. This covers injury, being dropped and leaving the league. Each is labelled "barely played", with the minutes. The rate without them is shown second, never as the headline.

**How independent is it?** Partly. VAEP and the key metrics read the same events: a goal counts in both. But VAEP is a separate model with its own scale, and the pick score itself is never used as evidence.

**How noisy is it?** Very. Odd against even matches, before the freeze only, at least 225 minutes in each:

| | CB | FB | DM_CM | AM_W | ST |
|---|---|---|---|---|---|
| VAEP | 0.19 | 0.05 | 0.20 | 0.05 | 0.05 |
| VAEP without shots | 0.22 | 0.10 | 0.57 | 0.55 | 0.26 |

So the same hit rate is also reported with **VAEP without shots** (`vaep` minus `vaep_shot`). It is a second view and cannot change the verdict.

## 6. The baselines

Each picks 5 per outfield group from the same eligible players, before the freeze, and is scored the same way. Ties go to more minutes, then lower `player_id`.

1. **Goals plus assists:** total goals (`shots.is_goal`, penalties included) plus total `assists`. What anyone could read in a newspaper.
2. **Most minutes:** total minutes.
3. **Random:** 5 drawn from each group without replacement, worked out exactly (hypergeometric), not simulated.

**Reference line, not a hurdle:** the top 5 by first-half VAEP per 90 in the frozen build. It has the unfair advantage of being the outcome measured earlier.

With the counts above, random picks expect 6.8 hits of 25 (27%), and 95% of random draws give 3 to 11. **ScoutLens needs 11 hits** for the chance of random doing as well to fall under 5% (4.4%; 10 hits gives 10.2%). Phase 5 recomputes this from the actual counts.

## 7. Uncertainty

- **Against random:** the exact chance that random picks score at least as many hits.
- **Hit rates, and differences from baselines 1 and 2:** 95% bootstrap intervals that resample whole **clubs**, because teammates rise and fall together. 10,000 resamples, seed 20160101, percentile method, every rule on the same resamples. Use `bootstrap_draws` and `paired_difference` in `data/ml/ml/common/bootstrap.py`: one row per eligible outfield player sorted by `player_id`, `y` = hit, prediction = picked or not, group = club with most minutes before the freeze (ties: lower `team_id`), metric = hits among picks / picks.
- **Whole-ranking check:** among all eligible outfield players who reached 450 minutes after (244), the Pearson correlation between score percentile and outcome percentile, both within the group and among those players, with the same bootstrap.

**Power, stated in advance.** If score and outcome correlate at 0.2 within a position, the hit test succeeds about 34% of the time; at 0.3, about 59%. The whole-ranking check detects 0.2 about 83% of the time. A failed hit test is therefore weak evidence that the ranking is useless, but it still means the shortlist was not shown to work.

## 8. The verdict

**The shortlist passes** only if both hold:
1. the chance of random doing as well is under 5%;
2. it has strictly more hits than goals plus assists, **and** than most minutes.

If it passes but a difference interval includes zero, the write-up says "ahead, but not proven" for that baseline.

**A player is found** if in the top 5 of their group.

| Shortlist | Found | Headline |
|---|---|---|
| Passes | 3 | Yes |
| Passes | 1 or 2 | Partly: names found and missed in the same sentence |
| Passes | 0 | No, not these three |
| Fails | any | **No.** Any of the three on the list could be luck |

So "ScoutLens would not have found them" means the shortlist fails, or none of the three is on it. If it fails but the whole-ranking interval is above zero, we may add that the ranking carries some signal. That does not change the "No".

## 9. The three players

For each, whatever the result:
- frozen position group, minutes, rank and pool size, score, and each key-metric percentile;
- found or not, whether in the app's usual top 3, and which baselines also picked them. **If goals plus assists finds a player too, we say ScoutLens added nothing there;**
- the 5 most similar players at the freeze, from the app's similarity (noise-whitened cosine refitted on "before" matches, no filters), with score, shared strengths and biggest difference. If a group has no whitening matrix, the app's fallback (weighted cosine) is used and named. This is description, not a test;
- after the freeze: minutes, VAEP per 90, percentile, hit or not. Goals, assists and key metrics per 90 are shown as description only.

| | Hit | No hit |
|---|---|---|
| **In the top 5** | Found, and it held up | Found, but it did not hold up: a miss |
| **Not in the top 5** | **Missed: the tool's failure** | Not found, and the second half did not contradict it |

A player under 450 minutes before the freeze is not found.

## 10. What is published

Every pick with its result, misses beside hits; every baseline; both outcome views; the whole-ranking check; and all of these sensitivity checks, labelled as such. None can change the verdict.
1. Eligibility at 900 minutes.
2. Top 3 picks instead of 5.
3. Hit line at 75, and at 50.
4. Barely-played players removed.

No table of real players' figures is committed (ADR 0007).

## 11. Known weaknesses

- **One season, one league, 25 picks.** Only a large effect can show.
- **Small groups.** With 34 strikers, one place moves a percentile by about 3 points.
- **Team effects.** Good teams lift both the picks and VAEP. Club resampling widens the intervals; it does not remove the bias.
- **Written by people who know the ending.** The author has used ScoutLens with full-season data, and the AI model that drafted this knows how the season ended. Using an existing rule limits the damage but cannot remove it.
- **Chosen on the full season.** Key metrics, model types, thresholds and the similarity method were picked while looking at all 38 rounds. Refitting removes leaked values, not leaked choices.
- **The rule favours all-rounders.** Someone excellent at two key metrics and ordinary at three will not rank high. We leave that alone.
- **"Found" is not "discovered".** The rule knows nothing about price or fame, so an established star counts like an unknown.
- **VAEP is noisy and cannot see off-ball work**, which hurts defenders most.
- **Weaker frozen models,** fitted on half the data.

## 12. What was seen before approval

No player's ranking, percentile or similar players was looked up, printed or queried, in either half. Seen, without names: match counts, pool sizes, how many eligible players reached 450 and 900 minutes after January, counts of players with enough passes and tackles, 12 of 317 eligible players whose frozen and full-season groups differ, published full-season split-half reliabilities, and the pre-freeze reliabilities of nine candidate outcomes. That last list informed the choice of outcome. No link between picks and outcomes was computed.

## Changes

### 22 December 2026: Details settled before any result was seen

Approved by the author. Each settles a point the rules above leave open.

1. **900-minute check.** Pools, percentiles, picks, baselines and peers are all rebuilt from players with 900+ minutes before the freeze. Peers still need 450 minutes after. Position groups and models are unchanged.
2. **Barely-played players removed.** Those picks are dropped, not replaced. Random draws the same number per position as ScoutLens has left, from players who reached 450 minutes after.
3. **Top 3.** Every rule and the random draw use 3 per position.
4. **Whole-ranking check.** Percentiles are worked out once, then clubs are resampled. They are not recalculated for each resample.
5. **Random** gets its exact 95% range, not a bootstrap interval.
6. **The three players.** One with under 450 minutes after the freeze counts as "no hit".

### 25 December 2026: A second measure, danger stopped (added after the results)

Added at the author's request, after the results of this study were known. A trial on the real data had also been seen before this entry was written: ScoutLens 11 hits of 25, goals plus assists 9, most minutes 8, random picks 6.8 on average. **It cannot change the verdict**, which is still decided by section 8 on the VAEP view alone.

The rule:

- **Measure:** 90 x (sum of `vaep` + danger stopped) / sum of minutes, over the same matches and minutes as the VAEP view in section 5, rounded to 6 decimals.
- **Danger stopped:** for each of a player's actions that has a position, the value of the expected-threat grid (`data/ml/exports/xt/xt_grid.json`) at that spot as the opponent sees it, (120 - x, 80 - y). A point off the pitch takes the edge cell.
- **Added** for a tackle (a Duel) or an Interception whose outcome is Won, Success In Play or Success Out, and for every Block, Clearance and Ball Recovery.
- **Subtracted** for every Dribbled Past.
- **Unchanged:** the picks, the peers, the percentile, the hit line, the random odds, the intervals and the sensitivity checks of the other views. The whole-ranking check is not run on it.

Counting loose balls, and weighing both parts equally, are judgements. Two other versions had been tried: without loose balls, ScoutLens had 11 hits and goals plus assists 10; with danger stopped alone and no VAEP, 5 and 6. The measure favours defenders in weaker teams, who have more danger to stop. The formula is not changed after the real run, whatever it gives.

### 25 December 2026: A combined shortlist (added after the results)

Added at the author's request, after the results of this study were known: ScoutLens and goals plus assists each had 13 hits of 25. A trial of this list had also been seen before this entry was written: 15 hits of 25 on VAEP, 13 without shots, 11 of 15 with three picks a position, 15 at the 75th percentile line, 17 at the 50th, and 11 with danger stopped. Other ways of combining the two lists had been tried as well: averaging the two scores gave about 11, and taking turns with goals plus assists first gave 16. **It cannot change the verdict.** It is not a baseline.

The rule:

- In each outfield position, take ScoutLens's 1st pick, then the 1st pick of goals plus assists, then each one's 2nd, and so on until there are five names. A name already on the list is skipped.
- Both orders are the full rankings the two rules use for their own picks, in every sensitivity check. The top-3 check stops at three names.
- It gets the same exact random odds, intervals and sensitivity checks as the other rules.
- It is not counted in "Also picked by".

ScoutLens goes first because it is the tool being tested, not because of the score.

### 27 December 2026: The page leads with the finds (after the results)

Chosen by the author after the results were known. The case study page, its band on Home and its preview image now lead with the players ScoutLens found and goals plus assists did not, and with the combined shortlist, marked as added later. No rule, pick or figure changed. **The verdict is unchanged** and is still shown in the first part of the page, with the count of hits goals plus assists had that ScoutLens did not under the finds.
