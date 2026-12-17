# Model card: Hierarchical finishing model, v1

A logistic model with xG as the baseline, a position offset and a shrunk player effect. The player effect does not measurably predict even-half goals better than xG and position alone: held-out log loss difference +0.0000, 95% CI [-0.0000, +0.0000]. Only 0 of 349 players with 5+ shots have an 80% interval that excludes zero.

## Model details

- goal ~ Bernoulli(sigmoid(logit(xG) + position offset + player effect)), player effect ~ Normal(0, tau^2). xG is the shipped model.
- Fitted by empirical Bayes: position offsets and tau by maximum marginal likelihood, the player integral exact by 25-node Gauss-Hermite quadrature; player posteriors are closed-form sums over the same nodes. PyMC was not used because it needs a C compiler this machine lacks.
- Player-effect spread tau: maximum-likelihood estimate 0.0025 log-odds (at the lower bound of the search, i.e. zero); a likelihood-ratio test at the zero boundary rejects every tau above 0.14 (one-sided 95%). A bootstrap interval is not given: at the boundary it collapses onto the estimate and says nothing.

## Intended use

- Say how much of a player's finishing record is skill rather than luck, with an interval.
- Not a ranking of finishers: with one season the intervals are wide and most players are indistinguishable from xG.

## Data

- StatsBomb Open Data, Premier League 2015/16 only: 9815 non-penalty outfield shots, 450 players.
- Only aggregate figures are committed.

## Position offsets (log-odds added to xG)

Positive means the group scores more often than the xG model says.

| Group | Offset [95% CI] |
|---|---|
| AM_W | +0.147 [+0.041, +0.255] |
| CB | -0.295 [-0.601, -0.097] |
| DM_CM | -0.270 [-0.505, -0.051] |
| FB | -0.166 [-0.468, +0.110] |
| ST | -0.000 [-0.153, +0.116] |

## Out of sample (fit on odd matches, score 4811 even-match shots)

| Predictor | Log loss |
|---|---|
| xg_only | 0.2593 |
| xg_plus_position | 0.2585 |
| xg_plus_position_and_player | 0.2585 |

## Stability of the finishing estimate (odd matches against even matches)

Correlation of each player's estimate in the two halves, for players with 3+ shots in each. Shrinking should raise it.

| Estimate | Players | Correlation |
|---|---|---|
| Raw (goals minus xG per shot) | 289 | -0.034 |
| Shrunk player effect | 289 | -0.089 |

## Limitations

- Compared with Bayes-xG by model class, not by number: it fits the same structure by MCMC on its own data and feature set; its published figures were not reproduced here.
- One season: about 8,000 shots over 400 players is little data for a skill that is, in the literature, small. The honest result may be 'indistinguishable from xG'.
- The player effect is one number per player, not per shot type, so a header specialist and a long-range shooter are pooled.
- xG is itself fitted on the same season; its errors are absorbed by the position offsets and player effects.

## Licence and ethics

- Derived from StatsBomb Open Data under its user agreement; no shot or player row is committed.
