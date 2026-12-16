# Model card: xG (expected goals), v1

Predicts the probability that a non-penalty shot becomes a goal, from shot geometry and context. Shipped: **logistic_regression**. A tuned XGBoost was added to the comparison and does not beat it on held-out log loss (difference +0.0009, 95% CI [-0.0038, +0.0055]).

## Model details

- Shipped model id: `xg-lr-3aa4f082`. Logistic regression on standardised features (coefficients folded back to raw units); an ONNX XGBoost is exported alongside.
- Features: distance and angle to goal, defenders in the shot cone, goalkeeper distance and off-line position, a missing-freeze-frame flag, first-time, under-pressure, body part, shot type, assist type.
- Penalties are excluded from fitting and priced at the empirical conversion rate (0.787, 61 training penalties).
- Trained on the training matches only, with C (and XGBoost early stopping) chosen on separate validation matches. No refit on all data.

## Intended use

- Rank and compare chances and players inside ScoutLens, and drive finishing and shot-quality metrics.
- Not a betting model, and not a substitute for StatsBomb's own xG, which uses richer freeze-frame information.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`).
- Non-penalty shots: 6623 train, 1185 validation, 2009 test; 258, 46 and 76 matches. The split is by match.
- Grouped CV pools 7808 shots from 304 matches.

## Held-out metrics (2009 shots, 76 matches)

95% intervals from a match-level cluster bootstrap (1000 resamples).

| Model | Log loss | Brier | AUC | ECE |
|---|---|---|---|---|
| logistic_regression | 0.2587 [0.2353, 0.2827] | 0.0732 [0.0647, 0.0818] | 0.7850 [0.7483, 0.8209] | 0.0141 [0.0115, 0.0296] |
| xgboost | 0.2646 [0.2403, 0.2897] | 0.0743 [0.0656, 0.0830] | 0.7741 [0.7375, 0.8082] | 0.0197 [0.0156, 0.0340] |
| xgboost_tuned | 0.2596 [0.2353, 0.2847] | 0.0729 [0.0644, 0.0813] | 0.7786 [0.7416, 0.8124] | 0.0105 [0.0103, 0.0281] |
| statsbomb_xg | 0.2522 [0.2272, 0.2763] | 0.0699 [0.0614, 0.0782] | 0.7910 [0.7525, 0.8283] | 0.0104 [0.0092, 0.0251] |

## Paired log-loss differences on the held-out matches

Model minus baseline on the same resampled matches. Negative is better.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0059 [+0.0009, +0.0111] | yes |
| xgboost_tuned vs logistic_regression | +0.0009 [-0.0038, +0.0055] | no |
| statsbomb_xg vs logistic_regression | -0.0066 [-0.0133, -0.0002] | yes |
| xgboost_tuned vs xgboost | -0.0050 [-0.0091, -0.0009] | yes |

## Grouped 5-fold cross-validation

Pooled out-of-fold log loss. The tuned model's CV score is optimistic: its hyperparameters were selected on these folds.

| Model | Log loss [95% CI] | Fold mean (SD) |
|---|---|---|
| logistic_regression | 0.2634 [0.2490, 0.2775] | 0.2635 (0.0168) |
| xgboost | 0.2662 [0.2521, 0.2799] | 0.2663 (0.0153) |
| xgboost_tuned | 0.2614 [0.2468, 0.2763] | 0.2617 (0.0174) |
| statsbomb_xg | 0.2531 [0.2389, 0.2676] | 0.2534 (0.0197) |

## Learning curve

Held-out log loss against training matches (5 random subsets per size).

| Matches | Logistic regression | XGBoost |
|---|---|---|
| 26 | 0.2720 (0.0040) | 0.2759 (0.0041) |
| 52 | 0.2666 (0.0010) | 0.2722 (0.0012) |
| 103 | 0.2622 (0.0013) | 0.2689 (0.0018) |
| 155 | 0.2611 (0.0007) | 0.2672 (0.0016) |
| 206 | 0.2596 (0.0005) | 0.2643 (0.0014) |
| 258 | 0.2587 (0.0000) | 0.2646 (0.0000) |

## Figures

![Reliability diagram with 95% Wilson bars](calibration.png)
![Learning curve](learning_curve.png)

## Limitations

- The held-out set has about 186 goals, so intervals are wide. StatsBomb's xG has the lower log loss by 0.0066 (paired difference 95% CI [-0.0133, -0.0002]); that gap is distinguishable from noise.
- One season may not be enough: logistic-regression log loss moves +0.0024 between 60% and 100% of the training matches, so the curve has not fully flattened.
- The goalkeeper and defender features come from freeze frames that exist for most, not all, shots; a flag covers the gap.
- Shot flags such as one-on-one, deflected and follows-dribble are not in v1.
- ECE is biased upwards at a 9% base rate and is compared across models, not read against zero.

## Licence and ethics

- This card holds aggregate numbers only. No StatsBomb event, shot or player rows are committed (docs/DATA_LICENCES.md).
- StatsBomb's xG is a benchmark, never a model input.
