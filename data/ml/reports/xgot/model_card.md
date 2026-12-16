# Model card: xGOT (post-shot expected goals), v1

Predicts the probability that an on-target, non-penalty shot is a goal, from the shot context and where the ball crossed the goal line. Placement adds information beyond the chance itself: held-out log loss difference against the same model without placement -0.0621, 95% CI [-0.0824, -0.0424].

## Model details

- Shipped model id: `xgot-lr-f7258cf4`. Logistic regression (standardised features, folded back to raw units); applied in the pipeline from coefficients.json.
- Features: the xG v2 shot features plus placement: distance from the goal's centre across the goal (dy), height (z), and their squares and product.
- On target means outcome in Goal, Saved, Saved to Post. Penalties are excluded.
- Units checked against the raw data: the highest goal in the data crosses the line at z = 2.50; the goal is 2.67 yards (8 ft) high, so end_z is in pitch yards.
- Used for goalkeeper goals prevented (xGOT faced minus goals conceded) and shot placement (xGOT minus xG on a player's on-target shots).

## Intended use

- Rate shot-stopping and finishing placement inside ScoutLens.
- Not a measure of a single shot's quality before it is taken (that is xG), and not a verdict on one goalkeeper from a handful of shots.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`). 3135 of 9908 shots are on target and non-penalty.
- On-target shots: 2087 train, 414 validation, 634 test, in the same matches as the xG split.
- Grouped CV pools 2501 shots from 304 matches.

## Held-out metrics (634 shots, 76 matches)

95% intervals from a match-level cluster bootstrap (1000 resamples).

| Model | Log loss | Brier | AUC | ECE |
|---|---|---|---|---|
| xgot_lr | 0.4627 [0.4281, 0.4987] | 0.1524 [0.1381, 0.1674] | 0.8156 [0.7775, 0.8480] | 0.0332 [0.0261, 0.0713] |
| context_only | 0.5248 [0.4932, 0.5565] | 0.1736 [0.1598, 0.1873] | 0.7479 [0.7002, 0.7926] | 0.0572 [0.0437, 0.0985] |
| statsbomb_recalibrated | 0.5202 [0.4807, 0.5562] | 0.1721 [0.1566, 0.1871] | 0.7440 [0.7000, 0.7846] | 0.0348 [0.0297, 0.0774] |
| base_rate | 0.6051 [0.5730, 0.6374] | 0.2073 [0.1922, 0.2224] | 0.5000 [0.5000, 0.5000] | 0.0466 [0.0262, 0.0719] |

## Paired log-loss differences (xgot_lr minus the named model)

Negative is better for xgot_lr, on the same resampled matches.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgot_lr vs context_only | -0.0621 [-0.0824, -0.0424] | yes |
| xgot_lr vs statsbomb_recalibrated | -0.0575 [-0.0827, -0.0286] | yes |
| xgot_lr vs base_rate | -0.1425 [-0.1787, -0.1023] | yes |

## Grouped 5-fold cross-validation

| Model | Log loss | Brier | AUC | ECE |
|---|---|---|---|---|
| xgot_lr | 0.4647 [0.4447, 0.4855] | 0.1528 [0.1445, 0.1611] | 0.8164 [0.7979, 0.8346] | 0.0377 [0.0274, 0.0546] |
| context_only | 0.5206 [0.5030, 0.5391] | 0.1727 [0.1651, 0.1806] | 0.7564 [0.7332, 0.7766] | 0.0451 [0.0348, 0.0631] |
| statsbomb_recalibrated | 0.5118 [0.4896, 0.5322] | 0.1688 [0.1599, 0.1770] | 0.7583 [0.7383, 0.7789] | 0.0299 [0.0222, 0.0500] |
| base_rate | 0.6033 [0.5869, 0.6195] | 0.2064 [0.1988, 0.2140] | 0.4841 [0.4605, 0.5082] | 0.0226 [0.0153, 0.0399] |

## Learning curve

Held-out log loss against training matches (5 random subsets per size).

| Matches | With placement | Context only |
|---|---|---|
| 26 | 0.5413 (0.0116) | 0.5487 (0.0050) |
| 52 | 0.5240 (0.0208) | 0.5348 (0.0058) |
| 103 | 0.4824 (0.0207) | 0.5317 (0.0070) |
| 155 | 0.4601 (0.0040) | 0.5314 (0.0022) |
| 206 | 0.4595 (0.0037) | 0.5281 (0.0016) |
| 258 | 0.4627 (0.0000) | 0.5248 (0.0000) |

## Figures

![Reliability diagram with 95% Wilson bars](calibration.png)
![Learning curve](learning_curve.png)

## Limitations

- Only about 186 goals in the held-out set: intervals are wide, and a single goalkeeper faces a few dozen on-target shots in a season, so goals prevented is noisy (see the shrinkage work).
- Placement is recorded to a tenth of a yard and only for shots that reach the goal frame; blocked and wayward shots have no xGOT.
- The model does not see the goalkeeper's starting position relative to the ball's path, only the freeze-frame distance and line, so some of a keeper's skill is credited to xGOT difficulty and some of an easy shot's difficulty to the keeper.
- A deflected shot's recorded end point is after the deflection, which the model treats as the intended placement.
- One season; the learning curve shows how much more data would help.

## Licence and ethics

- This card holds aggregate numbers only. No StatsBomb event, shot or player rows are committed (docs/DATA_LICENCES.md).
- StatsBomb's xG is a benchmark (recalibrated on the same shots), never a model input.
