# Position ratings: checks on the real data

Premier League 2015/16, pipeline 0.15.0, split `midfield-54fce3ee`. Counts and rates only, no players. To repeat, after `data:build`, from `data/ml`:

```
python -m ml.midfield.checks --before <a database built before the ratings>
```

The three checks were fixed in `docs/redesign/RATINGS_PLAN.md` before the real build. No weight or cut-off was changed afterwards.

## The three checks that could stop the work

| Check | Needed | Result | |
|---|---|---|---|
| Players in each midfield group | at least 20 | 36 holding (6), 31 box-to-box or playmaker (8) | passed |
| Same group in random halves of the season | at least 80% | 88.4% | passed |
| Centre-back score against team possession | under 0.30 | 0.19 | passed |

**Same group.** 200 random splits of the 380 matches into two halves. The means, spreads and centres stay those of the full season. Each split compares the players with 350 or more minutes in both halves (about 66). 88.4% is the mean; the lowest single split was 80.0%.

**Possession link.** Correlation over the 62 rated centre-backs with the team's share of passes while the player was on the pitch. With the key metrics used before it was 0.63.

## Pools

| Pool | Players |
|---|---|
| Centre-back | 62 |
| Holding midfielder (6) | 36 |
| Box-to-box or playmaker (8) | 31 |
| Between roles (also ranked in the second midfield group) | 8 |

"Defending" and "On the ball" have a correlation of -0.02.

## Steadiness

The correlation of a player's score between the two halves of each random split, averaged over the 200 splits (1 is perfect). "Full season" steps it up to the length of a season with Spearman-Brown, 2r / (1 + r). "Before" is the plain mean of the position's key metric percentiles, worked out on the same players.

| Rating | Before, half | New, half | Before, full season | New, full season |
|---|---|---|---|---|
| Centre-back | 0.64 | 0.49 | 0.78 | 0.66 |
| Holding midfielder (6) | 0.67 | 0.69 | 0.80 | 0.82 |
| Box-to-box or playmaker (8) | 0.81 | 0.79 | 0.90 | 0.88 |

The centre-back rating is less steady than before, as the plan expected: defending is noisier than passing.

In a half, percentiles are worked out among the pool's players with 350 or more minutes in both halves, and a success rate needs half the usual attempts.

## Team positions that changed

Position strength changes for centre-backs and midfielders only. A position is weak at 33 or lower and strong at 67 or higher. 20 teams.

| Flag | Before | After | Gained | Lost | Teams affected |
|---|---|---|---|---|---|
| Weak | 10 | 7 | 0 | 3 | 3 |
| Strong | 10 | 9 | 1 | 2 | 3 |

6 of the 20 teams have at least one weak or strong flag that changed. The recommended actions for a weak or a strong position follow these flags.
