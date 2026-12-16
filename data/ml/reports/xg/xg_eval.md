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
| logistic_regression | 0.2587 [0.2353, 0.2827] | 0.0732 [0.0647, 0.0818] | 0.7850 [0.7483, 0.8209] | 0.0141 [0.0115, 0.0296] |
| xgboost | 0.2646 [0.2403, 0.2897] | 0.0743 [0.0656, 0.0830] | 0.7741 [0.7375, 0.8082] | 0.0197 [0.0156, 0.0340] |
| xgboost_tuned | 0.2596 [0.2353, 0.2847] | 0.0729 [0.0644, 0.0813] | 0.7786 [0.7416, 0.8124] | 0.0105 [0.0103, 0.0281] |
| statsbomb_xg | 0.2522 [0.2272, 0.2763] | 0.0699 [0.0614, 0.0782] | 0.7910 [0.7525, 0.8283] | 0.0104 [0.0092, 0.0251] |

ECE is the equal-count 10-bin expected calibration error. With about 9% goals it is biased upwards, so compare it across models rather than against zero.

## Point metrics (v1 table, unchanged)

| Model | Log loss | Brier | AUC | Mean pred | Goal rate |
|---|---|---|---|---|---|
| logistic_regression | 0.2587 | 0.0732 | 0.7850 | 0.0950 | 0.0926 |
| xgboost | 0.2646 | 0.0743 | 0.7741 | 0.0939 | 0.0926 |
| statsbomb_xg | 0.2522 | 0.0699 | 0.7910 | 0.0913 | 0.0926 |

## Paired differences against logistic regression

Each row is model minus baseline on the SAME resampled matches, so the interval answers "is B really different from A". For log loss, Brier and ECE a negative value means the model is better; for AUC a positive one.

### Log loss

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0059 [+0.0009, +0.0111] | yes |
| xgboost_tuned vs logistic_regression | +0.0009 [-0.0038, +0.0055] | no |
| statsbomb_xg vs logistic_regression | -0.0066 [-0.0133, -0.0002] | yes |
| xgboost_tuned vs xgboost | -0.0050 [-0.0091, -0.0009] | yes |

### Brier

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0012 [-0.0005, +0.0029] | no |
| xgboost_tuned vs logistic_regression | -0.0003 [-0.0019, +0.0012] | no |
| statsbomb_xg vs logistic_regression | -0.0033 [-0.0057, -0.0013] | yes |
| xgboost_tuned vs xgboost | -0.0015 [-0.0030, +0.0001] | no |

### AUC

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | -0.0109 [-0.0240, +0.0018] | no |
| xgboost_tuned vs logistic_regression | -0.0064 [-0.0186, +0.0064] | no |
| statsbomb_xg vs logistic_regression | +0.0060 [-0.0081, +0.0203] | no |
| xgboost_tuned vs xgboost | +0.0046 [-0.0017, +0.0112] | no |

### ECE

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0057 [-0.0055, +0.0147] | no |
| xgboost_tuned vs logistic_regression | -0.0036 [-0.0123, +0.0088] | no |
| statsbomb_xg vs logistic_regression | -0.0037 [-0.0149, +0.0077] | no |
| xgboost_tuned vs xgboost | -0.0093 [-0.0164, +0.0051] | no |

## Tuned XGBoost

Optuna TPE search, 40 trials, scored by 5-fold CV grouped by match on the train+valid matches only. Best CV log loss 0.2621 (optimistic: it was selected on those folds). The held-out matches were never used in the search.

| Parameter | Value |
|---|---|
| eval_metric | logloss |
| random_state | 42 |
| n_jobs | 1 |
| tree_method | hist |
| n_estimators | 461 |
| learning_rate | 0.02603 |
| max_depth | 2 |
| min_child_weight | 1.454 |
| subsample | 0.5474 |
| colsample_bytree | 0.5294 |
| reg_lambda | 2.829 |

## Grouped cross-validation

5-fold CV by match over 304 train+valid matches (7808 shots). Pooled out-of-fold predictions, cluster bootstrap intervals. The tuned model's score here is optimistic (see above); the held-out table is the unbiased comparison.

| Model | Log loss | Brier | AUC | ECE | Fold log loss (mean, SD) |
|---|---|---|---|---|---|
| logistic_regression | 0.2634 [0.2490, 0.2775] | 0.0743 [0.0693, 0.0791] | 0.7773 [0.7603, 0.7942] | 0.0095 [0.0071, 0.0170] | 0.2635, 0.0168 |
| xgboost | 0.2662 [0.2521, 0.2799] | 0.0752 [0.0702, 0.0801] | 0.7752 [0.7586, 0.7911] | 0.0182 [0.0133, 0.0231] | 0.2663, 0.0153 |
| xgboost_tuned | 0.2614 [0.2468, 0.2763] | 0.0737 [0.0688, 0.0785] | 0.7792 [0.7622, 0.7954] | 0.0047 [0.0049, 0.0132] | 0.2617, 0.0174 |
| statsbomb_xg | 0.2531 [0.2389, 0.2676] | 0.0707 [0.0657, 0.0755] | 0.7966 [0.7795, 0.8122] | 0.0096 [0.0073, 0.0170] | 0.2534, 0.0197 |

### Paired log-loss differences (CV)

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| xgboost vs logistic_regression | +0.0028 [+0.0005, +0.0050] | yes |
| xgboost_tuned vs logistic_regression | -0.0019 [-0.0041, +0.0002] | no |
| statsbomb_xg vs logistic_regression | -0.0103 [-0.0140, -0.0062] | yes |
| xgboost_tuned vs xgboost | -0.0047 [-0.0067, -0.0026] | yes |

## Learning curve

Held-out log loss when training on a fraction of the training matches (5 random subsets each; one standard deviation). If the curve is still falling at 100%, more matches would help; if it is flat, the features are the limit.

![learning curve](learning_curve.png)

| Matches | Logistic regression | XGBoost |
|---|---|---|
| 26 | 0.2720 (SD 0.0040) | 0.2759 (SD 0.0041) |
| 52 | 0.2666 (SD 0.0010) | 0.2722 (SD 0.0012) |
| 103 | 0.2622 (SD 0.0013) | 0.2689 (SD 0.0018) |
| 155 | 0.2611 (SD 0.0007) | 0.2672 (SD 0.0016) |
| 206 | 0.2596 (SD 0.0005) | 0.2643 (SD 0.0014) |
| 258 | 0.2587 (SD 0.0000) | 0.2646 (SD 0.0000) |

StatsBomb's own xG on the same held-out matches: 0.2522.

## Feature effects (logistic regression)

Log-odds change per one standard deviation of each feature, with 95% match-level bootstrap intervals (refits on resampled training matches). Positive raises xG.

| Feature | Per-SD effect [95% CI] | Odds ratio |
|---|---|---|
| distance | -0.402 [-0.461, -0.346] | 0.67 |
| angle | +0.391 [+0.326, +0.462] | 1.48 |
| defenders_in_cone | -0.204 [-0.299, -0.103] | 0.82 |
| gk_distance | -0.314 [-0.376, -0.254] | 0.73 |
| gk_off_line | +0.207 [+0.163, +0.275] | 1.23 |
| ff_missing | +0.073 [-0.020, +0.124] | 1.08 |
| first_time | +0.043 [-0.028, +0.106] | 1.04 |
| under_pressure | -0.084 [-0.159, -0.003] | 0.92 |
| body_part=Right Foot | +0.061 [+0.008, +0.103] | 1.06 |
| body_part=Left Foot | +0.044 [-0.002, +0.092] | 1.05 |
| body_part=Head | -0.142 [-0.206, -0.073] | 0.87 |
| body_part=Other | +0.048 [-0.006, +0.104] | 1.05 |
| shot_type=Open Play | -0.123 [-0.181, -0.039] | 0.88 |
| shot_type=Free Kick | +0.074 [-0.002, +0.135] | 1.08 |
| assist_type=Regular Play | -0.049 [-0.129, +0.014] | 0.95 |
| assist_type=Cross | -0.091 [-0.164, -0.031] | 0.91 |
| assist_type=Corner | -0.102 [-0.180, -0.050] | 0.90 |
| assist_type=Through Ball | +0.096 [+0.028, +0.149] | 1.10 |
| assist_type=Free Kick | -0.030 [-0.112, +0.026] | 0.97 |
| assist_type=Recovery | -0.029 [-0.103, +0.032] | 0.97 |
| assist_type=Throw-in | +0.056 [-0.034, +0.126] | 1.06 |
| assist_type=Cut-back | -0.109 [-0.130, -0.083] | 0.90 |
| assist_type=Switch | -0.022 [-0.106, +0.034] | 0.98 |

## Calibration

![calibration](calibration.png)

### logistic_regression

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
| 1 | 201 | 0.0303 | 0.0100 [0.0027, 0.0355] |
| 2 | 201 | 0.0323 | 0.0249 [0.0107, 0.0569] |
| 3 | 201 | 0.0359 | 0.0249 [0.0107, 0.0569] |
| 4 | 201 | 0.0436 | 0.0547 [0.0308, 0.0953] |
| 5 | 201 | 0.0532 | 0.0547 [0.0308, 0.0953] |
| 6 | 201 | 0.0743 | 0.0597 [0.0345, 0.1014] |
| 7 | 201 | 0.0958 | 0.0896 [0.0574, 0.1371] |
| 8 | 201 | 0.1178 | 0.0995 [0.0653, 0.1487] |
| 9 | 201 | 0.1667 | 0.1393 [0.0982, 0.1940] |
| 10 | 200 | 0.2903 | 0.3700 [0.3061, 0.4388] |

### xgboost_tuned

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 201 | 0.0149 | 0.0050 [0.0009, 0.0276] |
| 2 | 201 | 0.0201 | 0.0199 [0.0078, 0.0500] |
| 3 | 201 | 0.0254 | 0.0249 [0.0107, 0.0569] |
| 4 | 201 | 0.0340 | 0.0647 [0.0382, 0.1075] |
| 5 | 201 | 0.0449 | 0.0498 [0.0272, 0.0891] |
| 6 | 201 | 0.0601 | 0.0697 [0.0419, 0.1135] |
| 7 | 201 | 0.0828 | 0.0796 [0.0496, 0.1254] |
| 8 | 201 | 0.1111 | 0.0896 [0.0574, 0.1371] |
| 9 | 201 | 0.1753 | 0.1542 [0.1108, 0.2106] |
| 10 | 200 | 0.3670 | 0.3700 [0.3061, 0.4388] |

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
