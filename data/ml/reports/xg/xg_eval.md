# xG model evaluation

Held-out matches only (split by match, seeded). Numbers only: no shot rows. Intervals are 95%, from a match-level cluster bootstrap (1000 resamples of whole matches).

- Scope: pl1516
- Shots (excl. penalties): train 6623, valid 1185, test 2009
- Matches: train 258, valid 46, test 76
- Penalty constant (empirical conversion, 61 training penalties): 0.787
- Shipped model (lowest held-out log loss among the v1 models): **logistic_regression**

## Held-out comparison with intervals

| Model | Log loss | Brier | AUC | ECE |
|---|---|---|---|---|
| logistic_regression | 0.2567 [0.2346, 0.2804] | 0.0725 [0.0645, 0.0809] | 0.7876 [0.7528, 0.8215] | 0.0124 [0.0101, 0.0267] |
| logistic_regression_v1 | 0.2587 [0.2353, 0.2827] | 0.0732 [0.0647, 0.0818] | 0.7850 [0.7483, 0.8209] | 0.0141 [0.0115, 0.0296] |
| xgboost | 0.2598 [0.2367, 0.2843] | 0.0728 [0.0647, 0.0810] | 0.7792 [0.7413, 0.8133] | 0.0187 [0.0137, 0.0318] |
| xgboost_tuned | 0.2592 [0.2369, 0.2826] | 0.0727 [0.0649, 0.0806] | 0.7820 [0.7453, 0.8152] | 0.0171 [0.0132, 0.0329] |
| statsbomb_xg | 0.2522 [0.2272, 0.2763] | 0.0699 [0.0614, 0.0782] | 0.7910 [0.7525, 0.8283] | 0.0104 [0.0092, 0.0251] |

ECE is the equal-count 10-bin expected calibration error. With about 9% goals it is biased upwards, so compare it across models rather than against zero.

## Point metrics (v1 table, unchanged)

| Model | Log loss | Brier | AUC | Mean pred | Goal rate |
|---|---|---|---|---|---|
| logistic_regression | 0.2567 | 0.0725 | 0.7876 | 0.0972 | 0.0926 |
| xgboost | 0.2598 | 0.0728 | 0.7792 | 0.0957 | 0.0926 |
| statsbomb_xg | 0.2522 | 0.0699 | 0.7910 | 0.0913 | 0.0926 |

## Paired differences against logistic regression

Each row is model minus baseline on the SAME resampled matches, so the interval answers "is B really different from A". For log loss, Brier and ECE a negative value means the model is better; for AUC a positive one.

### Log loss

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0031 [-0.0015, +0.0079] | no |
| xgboost_tuned vs logistic_regression | +0.0025 [-0.0023, +0.0071] | no |
| statsbomb_xg vs logistic_regression | -0.0045 [-0.0138, +0.0040] | no |
| logistic_regression vs logistic_regression_v1 | -0.0020 [-0.0074, +0.0034] | no |
| xgboost_tuned vs xgboost | -0.0007 [-0.0039, +0.0024] | no |

### Brier

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0003 [-0.0011, +0.0017] | no |
| xgboost_tuned vs logistic_regression | +0.0002 [-0.0016, +0.0019] | no |
| statsbomb_xg vs logistic_regression | -0.0026 [-0.0057, -0.0000] | yes |
| logistic_regression vs logistic_regression_v1 | -0.0007 [-0.0025, +0.0012] | no |
| xgboost_tuned vs xgboost | -0.0001 [-0.0013, +0.0011] | no |

### AUC

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | -0.0084 [-0.0203, +0.0042] | no |
| xgboost_tuned vs logistic_regression | -0.0056 [-0.0169, +0.0058] | no |
| statsbomb_xg vs logistic_regression | +0.0034 [-0.0182, +0.0239] | no |
| logistic_regression vs logistic_regression_v1 | +0.0025 [-0.0086, +0.0153] | no |
| xgboost_tuned vs xgboost | +0.0028 [-0.0031, +0.0086] | no |

### ECE

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0063 [-0.0045, +0.0149] | no |
| xgboost_tuned vs logistic_regression | +0.0047 [-0.0070, +0.0155] | no |
| statsbomb_xg vs logistic_regression | -0.0020 [-0.0114, +0.0082] | no |
| logistic_regression vs logistic_regression_v1 | -0.0016 [-0.0109, +0.0068] | no |
| xgboost_tuned vs xgboost | -0.0016 [-0.0126, +0.0104] | no |

## Tuned XGBoost

Optuna TPE search, 40 trials, scored by 5-fold CV grouped by match on the train+valid matches only. Best CV log loss 0.2550 (optimistic: it was selected on those folds). The held-out matches were never used in the search.

| Parameter | Value |
|---|---|
| eval_metric | logloss |
| random_state | 42 |
| n_jobs | 1 |
| tree_method | hist |
| n_estimators | 667 |
| learning_rate | 0.0506 |
| max_depth | 2 |
| min_child_weight | 2.892 |
| subsample | 0.9595 |
| colsample_bytree | 0.4761 |
| reg_lambda | 35.68 |

## Grouped cross-validation

5-fold CV by match over 304 train+valid matches (7808 shots). Pooled out-of-fold predictions, cluster bootstrap intervals. The tuned model's score here is optimistic (see above); the held-out table is the unbiased comparison.

| Model | Log loss | Brier | AUC | ECE | Fold log loss (mean, SD) |
|---|---|---|---|---|---|
| logistic_regression | 0.2560 [0.2419, 0.2697] | 0.0723 [0.0676, 0.0771] | 0.7940 [0.7761, 0.8104] | 0.0093 [0.0067, 0.0162] | 0.2562, 0.0168 |
| logistic_regression_v1 | 0.2634 [0.2490, 0.2775] | 0.0743 [0.0693, 0.0791] | 0.7773 [0.7603, 0.7942] | 0.0095 [0.0071, 0.0170] | 0.2635, 0.0168 |
| xgboost | 0.2622 [0.2476, 0.2763] | 0.0739 [0.0691, 0.0788] | 0.7785 [0.7607, 0.7951] | 0.0056 [0.0054, 0.0145] | 0.2623, 0.0158 |
| xgboost_tuned | 0.2545 [0.2407, 0.2688] | 0.0718 [0.0672, 0.0764] | 0.7958 [0.7786, 0.8120] | 0.0063 [0.0055, 0.0138] | 0.2548, 0.0182 |
| statsbomb_xg | 0.2531 [0.2389, 0.2676] | 0.0707 [0.0657, 0.0755] | 0.7966 [0.7795, 0.8122] | 0.0096 [0.0073, 0.0170] | 0.2534, 0.0197 |

### Paired log-loss differences (CV)

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0061 [+0.0028, +0.0098] | yes |
| xgboost_tuned vs logistic_regression | -0.0016 [-0.0040, +0.0011] | no |
| statsbomb_xg vs logistic_regression | -0.0030 [-0.0080, +0.0022] | no |
| logistic_regression vs logistic_regression_v1 | -0.0073 [-0.0107, -0.0043] | yes |
| xgboost_tuned vs xgboost | -0.0077 [-0.0110, -0.0048] | yes |

## Learning curve

Held-out log loss when training on a fraction of the training matches (5 random subsets each; one standard deviation). If the curve is still falling at 100%, more matches would help; if it is flat, the features are the limit.

![learning curve](learning_curve.png)

| Matches | Logistic regression | XGBoost |
|---|---|---|
| 26 | 0.2696 (SD 0.0037) | 0.2759 (SD 0.0042) |
| 52 | 0.2638 (SD 0.0008) | 0.2723 (SD 0.0012) |
| 103 | 0.2597 (SD 0.0013) | 0.2688 (SD 0.0014) |
| 155 | 0.2587 (SD 0.0010) | 0.2667 (SD 0.0016) |
| 206 | 0.2577 (SD 0.0004) | 0.2641 (SD 0.0012) |
| 258 | 0.2567 (SD 0.0000) | 0.2598 (SD 0.0000) |

StatsBomb's own xG on the same held-out matches: 0.2522.

## Feature effects (logistic regression)

Log-odds change per one standard deviation of each feature, with 95% match-level bootstrap intervals (refits on resampled training matches). Positive raises xG.

| Feature | Per-SD effect [95% CI] | Odds ratio |
|---|---|---|
| distance | -0.398 [-0.454, -0.340] | 0.67 |
| angle | +0.393 [+0.332, +0.464] | 1.48 |
| defenders_in_cone | -0.201 [-0.299, -0.108] | 0.82 |
| gk_distance | -0.301 [-0.364, -0.238] | 0.74 |
| gk_off_line | +0.203 [+0.154, +0.271] | 1.23 |
| ff_missing | +0.076 [-0.019, +0.128] | 1.08 |
| first_time | +0.090 [+0.013, +0.157] | 1.09 |
| under_pressure | -0.069 [-0.138, +0.012] | 0.93 |
| one_on_one | +0.117 [+0.063, +0.174] | 1.12 |
| follows_dribble | +0.013 [-0.055, +0.052] | 1.01 |
| deflected | +0.272 [+0.215, +0.324] | 1.31 |
| body_part=Right Foot | +0.061 [+0.007, +0.104] | 1.06 |
| body_part=Left Foot | +0.040 [-0.007, +0.091] | 1.04 |
| body_part=Head | -0.136 [-0.198, -0.065] | 0.87 |
| body_part=Other | +0.050 [-0.003, +0.107] | 1.05 |
| shot_type=Open Play | -0.125 [-0.180, -0.041] | 0.88 |
| shot_type=Free Kick | +0.076 [-0.006, +0.135] | 1.08 |
| assist_type=Regular Play | -0.050 [-0.125, +0.017] | 0.95 |
| assist_type=Cross | -0.086 [-0.162, -0.028] | 0.92 |
| assist_type=Corner | -0.084 [-0.166, -0.033] | 0.92 |
| assist_type=Through Ball | +0.083 [+0.019, +0.137] | 1.09 |
| assist_type=Free Kick | -0.036 [-0.120, +0.024] | 0.96 |
| assist_type=Recovery | -0.023 [-0.103, +0.034] | 0.98 |
| assist_type=Throw-in | +0.055 [-0.034, +0.119] | 1.06 |
| assist_type=Cut-back | -0.106 [-0.125, -0.080] | 0.90 |
| assist_type=Switch | -0.019 [-0.102, +0.036] | 0.98 |

## Calibration

![calibration](calibration.png)

### logistic_regression

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0144 | 0.0100 [0.0027, 0.0355] |
| 2 | 201 | 0.0243 | 0.0050 [0.0009, 0.0276] |
| 3 | 201 | 0.0324 | 0.0348 [0.0170, 0.0701] |
| 4 | 201 | 0.0413 | 0.0597 [0.0345, 0.1014] |
| 5 | 201 | 0.0514 | 0.0398 [0.0203, 0.0766] |
| 6 | 201 | 0.0653 | 0.0746 [0.0457, 0.1195] |
| 7 | 201 | 0.0832 | 0.0746 [0.0457, 0.1195] |
| 8 | 201 | 0.1136 | 0.0846 [0.0535, 0.1313] |
| 9 | 201 | 0.1712 | 0.1592 [0.1151, 0.2161] |
| 10 | 200 | 0.3757 | 0.3850 [0.3203, 0.4540] |

### logistic_regression_v1

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0158 | 0.0100 [0.0027, 0.0355] |
| 2 | 201 | 0.0266 | 0.0050 [0.0009, 0.0276] |
| 3 | 201 | 0.0352 | 0.0398 [0.0203, 0.0766] |
| 4 | 201 | 0.0446 | 0.0597 [0.0345, 0.1014] |
| 5 | 201 | 0.0552 | 0.0597 [0.0345, 0.1014] |
| 6 | 201 | 0.0691 | 0.0547 [0.0308, 0.0953] |
| 7 | 201 | 0.0863 | 0.0647 [0.0382, 0.1075] |
| 8 | 201 | 0.1133 | 0.0945 [0.0614, 0.1429] |
| 9 | 201 | 0.1633 | 0.1692 [0.1236, 0.2271] |
| 10 | 200 | 0.3413 | 0.3700 [0.3061, 0.4388] |

### xgboost

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0191 | 0.0100 [0.0027, 0.0355] |
| 2 | 201 | 0.0224 | 0.0249 [0.0107, 0.0569] |
| 3 | 201 | 0.0266 | 0.0199 [0.0078, 0.0500] |
| 4 | 201 | 0.0344 | 0.0597 [0.0345, 0.1014] |
| 5 | 201 | 0.0450 | 0.0547 [0.0308, 0.0953] |
| 6 | 201 | 0.0661 | 0.0448 [0.0237, 0.0829] |
| 7 | 201 | 0.0881 | 0.0995 [0.0653, 0.1487] |
| 8 | 201 | 0.1174 | 0.0896 [0.0574, 0.1371] |
| 9 | 201 | 0.1833 | 0.1393 [0.0982, 0.1940] |
| 10 | 200 | 0.3559 | 0.3850 [0.3203, 0.4540] |

### xgboost_tuned

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0134 | 0.0149 [0.0051, 0.0430] |
| 2 | 201 | 0.0179 | 0.0149 [0.0051, 0.0430] |
| 3 | 201 | 0.0230 | 0.0100 [0.0027, 0.0355] |
| 4 | 201 | 0.0297 | 0.0597 [0.0345, 0.1014] |
| 5 | 201 | 0.0397 | 0.0597 [0.0345, 0.1014] |
| 6 | 201 | 0.0565 | 0.0697 [0.0419, 0.1135] |
| 7 | 201 | 0.0802 | 0.0647 [0.0382, 0.1075] |
| 8 | 201 | 0.1137 | 0.1144 [0.0775, 0.1658] |
| 9 | 201 | 0.1880 | 0.1493 [0.1066, 0.2051] |
| 10 | 200 | 0.4057 | 0.3700 [0.3061, 0.4388] |

### statsbomb_xg

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0106 | 0.0249 [0.0107, 0.0569] |
| 2 | 201 | 0.0214 | 0.0100 [0.0027, 0.0355] |
| 3 | 201 | 0.0290 | 0.0348 [0.0170, 0.0701] |
| 4 | 201 | 0.0375 | 0.0249 [0.0107, 0.0569] |
| 5 | 201 | 0.0465 | 0.0398 [0.0203, 0.0766] |
| 6 | 201 | 0.0580 | 0.0647 [0.0382, 0.1075] |
| 7 | 201 | 0.0753 | 0.0796 [0.0496, 0.1254] |
| 8 | 201 | 0.1010 | 0.1144 [0.0775, 0.1658] |
| 9 | 201 | 0.1591 | 0.1443 [0.1024, 0.1995] |
| 10 | 200 | 0.3758 | 0.3900 [0.3251, 0.4591] |
