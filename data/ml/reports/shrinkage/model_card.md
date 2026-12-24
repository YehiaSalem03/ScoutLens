# Model card: Empirical-Bayes shrinkage of player metrics, v1

Shrinks per-90 and rate metrics towards their position-group prior, so a player with few minutes gets an honest estimate and interval instead of a hidden row. Out of sample it removes +26.2% of squared error on average (95% CI +23.9% to +28.1%); it helped 43 of 43 metrics.

## Model details

- Shipped model id: `shrink-eb-4c31afaa` (exports/shrinkage/priors.json, applied by the pipeline; `data:build` needs no Python).
- Counts and per-90 sums (including xG and xT totals): Gamma-Poisson. Fitted by marginal likelihood per metric and position group, with a Pearson dispersion that widens the interval for match-to-match clustering.
- Rates (pass completion, tackle, dribble, aerial and cross success, and the share of pressures that are counterpresses): beta-binomial with a design-effect correction on the attempts.
- Signed metrics (xT added, goals prevented, shot placement): Normal-Normal, with each player's sampling variance taken from their own match-level spread.
- Priors use players with at least 300 minutes. Published intervals are 80% central posterior intervals.
- Left without an interval: VAEP per 90 and its parts (a sum of signed values rather than a count, so it needs its own family and check); possession share (it describes the matches played, not a skill, and its attempts are minutes rather than separate tries); and aerials lost, possession-adjusted interceptions and crosses (on the positions they are ranked for, the odd/even check did not show that shrinking beats the raw rate). The averages on this card cover only the metrics that ship, so those three are not in them. configs/shrinkage.yaml holds the list and the measured figures.
- Left without an interval in some positions: cross accuracy for full-backs, goal-creating actions for strikers, and assists for both. All three metrics passed the odd/even check, and these positions were removed after seeing the results: the fit found little spread between players there, so everyone got a similar narrow range and most players' own published figure fell outside it. Assists for strikers is the mildest case. The scores here leave those positions out.

## Intended use

- Show players between 300 and 900 minutes with an interval instead of hiding them, and draw that interval on the percentile bars.
- Give the Squad lab a range that comes from the data's own uncertainty.
- Not a prediction of next season: it estimates the rate this season's matches support, shrunk towards the position group.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`): 550 players, 10469 player-matches.
- Per-match counts come from the pipeline's own tables. Only fitted priors and aggregate scores are committed, never a player row.

## Out-of-sample error, shrunk against raw (fit on odd matches, test on even)

Each player's matches are numbered by date; odd ones fit the prior and the player's estimate, even ones are the test. Error is the exposure-weighted squared error of the even-half rate. 'Removed' is 1 minus shrunk/raw error, so positive means shrinking helped; the interval resamples players (1000 draws). Players need 150 minutes in each half. The last three columns score only the position groups the metric is ranked for, so groups that are never shown it do not flatter the result.

| Metric | Model | Players | Error removed [95% CI] | Players under 900 min | 80% predictive coverage | Ranked positions: players | Ranked: error removed [95% CI] | Ranked: 80% coverage |
|---|---|---|---|---|---|---|---|---|
| cross_accuracy_pct | Beta-binomial | 232 | +51.7% [+40.6%, +60.0%] | +64.1% | 90% | 94 | +43.6% [+23.5%, +59.3%] | 88% |
| dribble_success_pct | Beta-binomial | 356 | +50.4% [+42.5%, +57.5%] | +40.2% | 81% | 221 | +44.2% [+34.1%, +54.2%] | 79% |
| tackle_win_pct | Beta-binomial | 371 | +49.4% [+40.6%, +56.7%] | +66.5% | 79% | 227 | +44.2% [+33.8%, +54.0%] | 81% |
| assists | Gamma-Poisson | 248 | +45.7% [+35.3%, +54.6%] | +59.8% | 88% | 179 | +46.8% [+35.3%, +55.8%] | 88% |
| gk_goals_prevented | Normal-Normal | 414 | +44.9% [+20.6%, +61.3%] | +20.5% | 99% | 35 | +44.9% [+20.7%, +62.0%] | 86% |
| np_goals | Gamma-Poisson | 379 | +43.5% [+33.8%, +51.8%] | +37.2% | 84% | 152 | +43.5% [+32.2%, +52.9%] | 79% |
| gca | Gamma-Poisson | 358 | +38.3% [+27.5%, +47.0%] | +48.2% | 87% | 323 | +38.2% [+27.4%, +47.9%] | 86% |
| counterpress_pct | Beta-binomial | 397 | +36.5% [+28.1%, +43.9%] | +56.0% | 83% | 310 | +35.0% [+26.1%, +43.8%] | 81% |
| interceptions | Gamma-Poisson | 414 | +34.2% [+24.3%, +43.0%] | +34.4% | 85% | 227 | +30.2% [+19.4%, +40.2%] | 81% |
| gk_actions | Gamma-Poisson | 35 | +32.4% [-4.3%, +53.6%] | n/a | 86% | 35 | +32.4% [-4.3%, +53.6%] | 86% |
| cut_backs | Gamma-Poisson | 379 | +31.5% [+15.4%, +44.5%] | +14.9% | 88% | 227 | +32.6% [+15.1%, +46.4%] | 84% |
| dribbled_past | Gamma-Poisson | 414 | +31.2% [+23.3%, +38.2%] | +39.3% | 78% | 323 | +31.1% [+23.1%, +38.7%] | 79% |
| npxg | Gamma-Poisson | 414 | +30.0% [+19.7%, +38.6%] | +39.9% | 86% | 235 | +28.9% [+18.3%, +39.4%] | 83% |
| dispossessed | Gamma-Poisson | 414 | +29.7% [+20.7%, +38.5%] | +52.7% | 82% | 310 | +29.4% [+20.8%, +37.9%] | 80% |
| blocks | Gamma-Poisson | 414 | +28.7% [+20.0%, +37.5%] | +48.2% | 81% | 227 | +34.4% [+21.1%, +45.8%] | 81% |
| dribbles_completed | Gamma-Poisson | 414 | +26.9% [+20.2%, +33.3%] | +41.7% | 82% | 310 | +27.5% [+21.0%, +34.1%] | 82% |
| xg_buildup | Gamma-Poisson | 414 | +26.7% [+17.3%, +34.3%] | +37.0% | 82% | 379 | +26.4% [+17.5%, +34.2%] | 83% |
| clearances | Gamma-Poisson | 414 | +26.0% [+15.9%, +35.2%] | +52.6% | 83% | 144 | +27.0% [+13.2%, +39.6%] | 84% |
| pass_completion_under_pressure_pct | Beta-binomial | 414 | +25.6% [+16.4%, +33.3%] | +36.2% | 81% | 323 | +25.5% [+15.0%, +33.5%] | 80% |
| passes_into_box | Gamma-Poisson | 414 | +25.3% [+16.5%, +33.9%] | +53.2% | 83% | 310 | +25.6% [+16.3%, +34.6%] | 82% |
| ball_recoveries | Gamma-Poisson | 414 | +25.3% [+18.9%, +31.0%] | +37.3% | 76% | 323 | +23.6% [+16.8%, +30.0%] | 75% |
| counterpressures | Gamma-Poisson | 414 | +24.9% [+15.5%, +33.1%] | +46.8% | 80% | 310 | +23.5% [+13.9%, +32.0%] | 78% |
| xg_chain | Gamma-Poisson | 414 | +24.1% [+14.9%, +32.0%] | +32.7% | 81% | 379 | +23.9% [+15.5%, +32.1%] | 82% |
| aerial_win_pct | Beta-binomial | 378 | +24.1% [+14.6%, +32.5%] | +26.1% | 78% | 378 | +24.1% [+14.6%, +32.5%] | 78% |
| sca | Gamma-Poisson | 414 | +23.5% [+14.1%, +31.6%] | +38.1% | 82% | 379 | +23.6% [+14.1%, +31.8%] | 82% |
| fouls_won | Gamma-Poisson | 414 | +22.7% [+13.6%, +30.8%] | +20.5% | 82% | 310 | +21.2% [+10.9%, +30.3%] | 80% |
| tackles_won | Gamma-Poisson | 379 | +21.4% [+13.4%, +29.5%] | +24.9% | 82% | 323 | +22.9% [+14.5%, +30.9%] | 82% |
| miscontrols | Gamma-Poisson | 414 | +21.1% [+11.3%, +31.3%] | +32.9% | 80% | 310 | +20.5% [+10.0%, +30.9%] | 77% |
| box_touches | Gamma-Poisson | 414 | +20.6% [+11.9%, +28.4%] | +24.1% | 84% | 152 | +19.3% [+7.8%, +29.5%] | 77% |
| xa | Gamma-Poisson | 414 | +20.6% [+8.8%, +29.6%] | +37.9% | 84% | 310 | +20.8% [+8.8%, +30.9%] | 83% |
| key_passes | Gamma-Poisson | 414 | +19.7% [+8.7%, +29.6%] | +41.1% | 83% | 310 | +21.9% [+9.8%, +31.7%] | 83% |
| pressures | Gamma-Poisson | 414 | +18.1% [+11.5%, +24.7%] | +31.9% | 81% | 310 | +17.9% [+11.4%, +24.6%] | 80% |
| np_shots | Gamma-Poisson | 414 | +17.8% [+7.7%, +26.9%] | +37.9% | 81% | 235 | +18.1% [+6.5%, +28.6%] | 80% |
| fouls_committed | Gamma-Poisson | 414 | +17.3% [+8.6%, +25.1%] | +18.4% | 77% | 227 | +17.9% [+5.9%, +27.7%] | 76% |
| shot_placement | Normal-Normal | 414 | +17.3% [+1.3%, +30.6%] | +8.1% | 75% | 235 | +22.2% [+5.4%, +37.0%] | 70% |
| progressive_passes | Gamma-Poisson | 414 | +16.9% [+10.1%, +23.4%] | +27.6% | 82% | 358 | +16.5% [+9.9%, +22.4%] | 82% |
| progressive_carries | Gamma-Poisson | 414 | +14.8% [+8.9%, +20.5%] | +32.2% | 84% | 379 | +14.8% [+8.7%, +20.5%] | 83% |
| aerials_won | Gamma-Poisson | 414 | +14.3% [+5.2%, +23.3%] | +21.0% | 81% | 379 | +14.3% [+5.5%, +22.9%] | 80% |
| pass_completion_pct | Beta-binomial | 414 | +14.1% [+6.4%, +21.2%] | +24.5% | 82% | 414 | +14.1% [+6.4%, +21.2%] | 82% |
| passes_into_final_third | Gamma-Poisson | 414 | +13.9% [+5.9%, +22.1%] | +23.7% | 82% | 323 | +12.3% [+3.9%, +20.5%] | 82% |
| tackles_won_padj | Gamma-Poisson | 379 | +12.9% [+4.2%, +21.0%] | +17.3% | 83% | 323 | +13.6% [+4.7%, +21.9%] | 83% |
| switches | Gamma-Poisson | 414 | +11.9% [+3.7%, +19.6%] | +26.2% | 81% | 323 | +10.7% [+1.1%, +19.0%] | 80% |
| xt_added | Normal-Normal | 414 | +1.7% [-18.2%, +19.9%] | +34.2% | 77% | 379 | +1.5% [-20.0%, +20.7%] | 77% |

## Squad lab range, checked on the odd/even split (379 outfield players)

Contribution = np_goals + xa per 90. Each interval is built from the odd matches and scored against the contribution actually realised in the even matches.

| Interval | Stated level | Share of even-half values inside | Median half-width (per 90) |
|---|---|---|---|
| Old: raw rate, plus or minus |h1 - h2| / 2 | about 68% | 37% | 0.04 |
| Posterior of the rate itself (not shown in the Squad lab) | 80% | 29% | 0.04 |
| New: posterior predictive, with the even half's own sampling noise (what the panel shows) | 80% | 82% | 0.13 |

## Figures

![Error removed by shrinking, per metric](gain_by_metric.png)

## Limitations

- One season, one league: priors are fitted on the very players they are then applied to (standard empirical Bayes). The odd/even test is what checks that this helps, not the fit.
- Odd and even matches are interleaved in time, so form and fitness are shared between the halves. This test says nothing about next season.
- Dispersion is one number per metric and group; a player whose matches are unusually uneven gets an interval that is a little too narrow.
- Discrete count intervals over-cover slightly (a value on the edge counts as inside); the coverage column is therefore an upper bound.
- Where the fitted spread between players is close to zero, everyone gets nearly the same narrow range, and the odd/even test cannot see it because the held-out half's own noise is far larger. Check each position's spread before trusting a new prior.
- Position groups are the pipeline's season mode, so a player who changed role is shrunk towards one group.

## Licence and ethics

- Derived from StatsBomb Open Data under its user agreement. The priors are aggregate numbers; no event or player-level table is committed.
