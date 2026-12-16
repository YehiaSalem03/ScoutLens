# Model card: xG (expected goals), v2

Predicts the probability that a non-penalty shot becomes a goal, from shot geometry and context. Shipped: **logistic_regression** with the v2 shot flags (one-on-one, follows a dribble, deflected). Against v1 (no flags) the held-out log loss changes by -0.0020 (95% CI [-0.0074, +0.0034]) and the cross-validated one by -0.0073 ([-0.0107, -0.0043]). A tuned XGBoost was added to the comparison and does not beat it on held-out log loss (difference +0.0025, 95% CI [-0.0023, +0.0071]).

## Model details

- Shipped model id: `xg-lr-efab5af3`. Logistic regression on standardised features (coefficients folded back to raw units); an ONNX XGBoost is exported alongside.
- Features: distance and angle to goal, defenders in the shot cone, goalkeeper distance and off-line position, a missing-freeze-frame flag, first-time, under-pressure, the v2 flags one-on-one, follows-dribble and deflected, body part, shot type, assist type.
- Each shot's explanation is exact: coefficient times the feature's distance from the training mean, in log-odds, summing to the shot's distance from the average shot (coefficients.json `explain`).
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
| logistic_regression | 0.2567 [0.2346, 0.2804] | 0.0725 [0.0645, 0.0809] | 0.7876 [0.7528, 0.8215] | 0.0124 [0.0101, 0.0267] |
| logistic_regression_v1 | 0.2587 [0.2353, 0.2827] | 0.0732 [0.0647, 0.0818] | 0.7850 [0.7483, 0.8209] | 0.0141 [0.0115, 0.0296] |
| xgboost | 0.2598 [0.2367, 0.2843] | 0.0728 [0.0647, 0.0810] | 0.7792 [0.7413, 0.8133] | 0.0187 [0.0137, 0.0318] |
| xgboost_tuned | 0.2592 [0.2369, 0.2826] | 0.0727 [0.0649, 0.0806] | 0.7820 [0.7453, 0.8152] | 0.0171 [0.0132, 0.0329] |
| statsbomb_xg | 0.2522 [0.2272, 0.2763] | 0.0699 [0.0614, 0.0782] | 0.7910 [0.7525, 0.8283] | 0.0104 [0.0092, 0.0251] |

## Paired log-loss differences on the held-out matches

Model minus baseline on the same resampled matches. Negative is better.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0031 [-0.0015, +0.0079] | no |
| xgboost_tuned vs logistic_regression | +0.0025 [-0.0023, +0.0071] | no |
| statsbomb_xg vs logistic_regression | -0.0045 [-0.0138, +0.0040] | no |
| logistic_regression vs logistic_regression_v1 | -0.0020 [-0.0074, +0.0034] | no |
| xgboost_tuned vs xgboost | -0.0007 [-0.0039, +0.0024] | no |

## Grouped 5-fold cross-validation

Pooled out-of-fold log loss. The tuned model's CV score is optimistic: its hyperparameters were selected on these folds.

| Model | Log loss [95% CI] | Fold mean (SD) |
|---|---|---|
| logistic_regression | 0.2560 [0.2419, 0.2697] | 0.2562 (0.0168) |
| logistic_regression_v1 | 0.2634 [0.2490, 0.2775] | 0.2635 (0.0168) |
| xgboost | 0.2622 [0.2476, 0.2763] | 0.2623 (0.0158) |
| xgboost_tuned | 0.2545 [0.2407, 0.2688] | 0.2548 (0.0182) |
| statsbomb_xg | 0.2531 [0.2389, 0.2676] | 0.2534 (0.0197) |

## Learning curve

Held-out log loss against training matches (5 random subsets per size).

| Matches | Logistic regression | XGBoost |
|---|---|---|
| 26 | 0.2696 (0.0037) | 0.2759 (0.0042) |
| 52 | 0.2638 (0.0008) | 0.2723 (0.0012) |
| 103 | 0.2597 (0.0013) | 0.2688 (0.0014) |
| 155 | 0.2587 (0.0010) | 0.2667 (0.0016) |
| 206 | 0.2577 (0.0004) | 0.2641 (0.0012) |
| 258 | 0.2567 (0.0000) | 0.2598 (0.0000) |

## Figures

![Reliability diagram with 95% Wilson bars](calibration.png)
![Learning curve](learning_curve.png)

## Limitations

- The held-out set has about 186 goals, so intervals are wide. StatsBomb's xG has the lower log loss by 0.0045 (paired difference 95% CI [-0.0138, +0.0040]); that gap is not distinguishable from noise at this sample size.
- One season may not be enough: logistic-regression log loss moves +0.0020 between 60% and 100% of the training matches, so the curve has not fully flattened.
- The goalkeeper and defender features come from freeze frames that exist for most, not all, shots; a flag covers the gap.
- The flags are StatsBomb annotations recorded with the shot. Deflected is partly a description of what happened after the strike, so it makes the model slightly less of a pure pre-shot chance model; follows-dribble has only a handful of shots and its effect is not distinguishable from zero.
- ECE is biased upwards at a 9% base rate and is compared across models, not read against zero.

## Licence and ethics

- This card holds aggregate numbers only. No StatsBomb event, shot or player rows are committed (docs/DATA_LICENCES.md).
- StatsBomb's xG is a benchmark, never a model input.
