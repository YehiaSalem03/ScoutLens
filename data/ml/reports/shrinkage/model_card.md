# Model card: Empirical-Bayes shrinkage of player metrics, v1

Shrinks every per-90 and rate metric towards its position-group prior, so a player with few minutes gets an honest estimate and interval instead of a hidden row. Out of sample it removes +26.5% of squared error on average (95% CI +23.9% to +28.6%); it helped 29 of 29 metrics.

## Model details

- Shipped model id: `shrink-eb-8b3bae65` (exports/shrinkage/priors.json, applied by the pipeline; `data:build` needs no Python).
- Counts and per-90 sums (including xG and xT totals): Gamma-Poisson. Fitted by marginal likelihood per metric and position group, with a Pearson dispersion that widens the interval for match-to-match clustering.
- Rates (pass completion, tackle and dribble success): beta-binomial with a design-effect correction on the attempts.
- Signed metrics (xT added, goals prevented, shot placement): Normal-Normal, with each player's sampling variance taken from their own match-level spread.
- Priors use players with at least 300 minutes. Published intervals are 80% central posterior intervals.

## Intended use

- Show players between 300 and 900 minutes with an interval instead of hiding them, and draw that interval on the percentile bars.
- Give the Squad lab a range that comes from the data's own uncertainty.
- Not a prediction of next season: it estimates the rate this season's matches support, shrunk towards the position group.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`): 550 players, 10469 player-matches.
- Per-match counts come from the pipeline's own tables. Only fitted priors and aggregate scores are committed, never a player row.

## Out-of-sample error, shrunk against raw (fit on odd matches, test on even)

Each player's matches are numbered by date; odd ones fit the prior and the player's estimate, even ones are the test. Error is the exposure-weighted squared error of the even-half rate. 'Removed' is 1 minus shrunk/raw error, so positive means shrinking helped; the interval resamples players (1000 draws). Players need 150 minutes in each half.

| Metric | Model | Players | Error removed [95% CI] | Players under 900 min | 80% predictive coverage |
|---|---|---|---|---|---|
| dribble_success_pct | Beta-binomial | 356 | +50.4% [+42.5%, +57.5%] | +40.2% | 81% |
| tackle_win_pct | Beta-binomial | 371 | +49.4% [+40.6%, +56.7%] | +66.5% | 79% |
| assists | Gamma-Poisson | 379 | +45.8% [+37.5%, +53.1%] | +57.0% | 86% |
| gk_goals_prevented | Normal-Normal | 414 | +44.9% [+20.6%, +61.3%] | +20.5% | 99% |
| np_goals | Gamma-Poisson | 379 | +43.5% [+33.8%, +51.8%] | +37.2% | 84% |
| interceptions | Gamma-Poisson | 414 | +34.2% [+24.3%, +43.0%] | +34.4% | 85% |
| gk_actions | Gamma-Poisson | 35 | +32.4% [-4.3%, +53.6%] | n/a | 86% |
| dribbled_past | Gamma-Poisson | 414 | +31.2% [+23.3%, +38.2%] | +39.3% | 78% |
| npxg | Gamma-Poisson | 414 | +30.0% [+19.7%, +38.6%] | +39.9% | 86% |
| dispossessed | Gamma-Poisson | 414 | +29.7% [+20.7%, +38.5%] | +52.7% | 82% |
| blocks | Gamma-Poisson | 414 | +28.7% [+20.0%, +37.5%] | +48.2% | 81% |
| dribbles_completed | Gamma-Poisson | 414 | +26.9% [+20.2%, +33.3%] | +41.7% | 82% |
| clearances | Gamma-Poisson | 414 | +26.0% [+15.9%, +35.2%] | +52.6% | 83% |
| pass_completion_under_pressure_pct | Beta-binomial | 414 | +25.6% [+16.4%, +33.3%] | +36.2% | 81% |
| ball_recoveries | Gamma-Poisson | 414 | +25.3% [+18.9%, +31.0%] | +37.3% | 76% |
| fouls_won | Gamma-Poisson | 414 | +22.7% [+13.6%, +30.8%] | +20.5% | 82% |
| tackles_won | Gamma-Poisson | 379 | +21.4% [+13.4%, +29.5%] | +24.9% | 82% |
| miscontrols | Gamma-Poisson | 414 | +21.1% [+11.3%, +31.3%] | +32.9% | 80% |
| box_touches | Gamma-Poisson | 414 | +20.6% [+11.9%, +28.4%] | +24.1% | 84% |
| xa | Gamma-Poisson | 414 | +20.6% [+8.8%, +29.6%] | +37.9% | 84% |
| key_passes | Gamma-Poisson | 414 | +19.7% [+8.7%, +29.6%] | +41.1% | 83% |
| pressures | Gamma-Poisson | 414 | +18.1% [+11.5%, +24.7%] | +31.9% | 81% |
| np_shots | Gamma-Poisson | 414 | +17.8% [+7.7%, +26.9%] | +37.9% | 81% |
| fouls_committed | Gamma-Poisson | 414 | +17.3% [+8.6%, +25.1%] | +18.4% | 77% |
| shot_placement | Normal-Normal | 414 | +17.3% [+1.3%, +30.6%] | +8.1% | 75% |
| progressive_passes | Gamma-Poisson | 414 | +16.9% [+10.1%, +23.4%] | +27.6% | 82% |
| progressive_carries | Gamma-Poisson | 414 | +14.8% [+8.9%, +20.5%] | +32.2% | 84% |
| pass_completion_pct | Beta-binomial | 414 | +14.1% [+6.4%, +21.2%] | +24.5% | 82% |
| xt_added | Normal-Normal | 414 | +1.7% [-18.2%, +19.9%] | +34.2% | 77% |

## Squad lab range, checked on the odd/even split (379 outfield players)

Contribution = np_goals + xa per 90. Each interval is built from the odd matches and scored against the contribution actually realised in the even matches.

| Interval | Stated level | Share of even-half values inside | Median half-width (per 90) |
|---|---|---|---|
| Old: raw rate, plus or minus |h1 - h2| / 2 | about 68% | 37% | 0.04 |
| New: posterior of the rate itself (what the panel shows) | 80% | 29% | 0.04 |
| Posterior predictive (adds the even half's own sampling noise) | 80% | 82% | 0.13 |

## Figures

![Error removed by shrinking, per metric](gain_by_metric.png)

## Limitations

- One season, one league: priors are fitted on the very players they are then applied to (standard empirical Bayes). The odd/even test is what checks that this helps, not the fit.
- Odd and even matches are interleaved in time, so form and fitness are shared between the halves. This test says nothing about next season.
- Dispersion is one number per metric and group; a player whose matches are unusually uneven gets an interval that is a little too narrow.
- Discrete count intervals over-cover slightly (a value on the edge counts as inside); the coverage column is therefore an upper bound.
- Position groups are the pipeline's season mode, so a player who changed role is shrunk towards one group.

## Licence and ethics

- Derived from StatsBomb Open Data under its user agreement. The priors are aggregate numbers; no event or player-level table is committed.
