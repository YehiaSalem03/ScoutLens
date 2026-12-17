# VAEP evaluation

Out-of-fold only: every action is rated by models that never saw its match (5 folds by match). Aggregates only, no action or player rows. Intervals are 95%, from a match-level cluster bootstrap (200 resamples of whole matches).

- Scope: pl1516; 830078 actions in 380 matches; 117 features from the last three actions.
- Label horizon: the next 10 actions of the same period (the action itself counts).
- Fixed priors for penalties and corners (observed scoring rate in the horizon): penalty 0.813, corner 0.034.

## P(score within the horizon)

Base rate 0.0099 over 830078 actions. Skill is the log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0558 [0.0528, 0.0592] | 0.0098 [0.0092, 0.0106] | 0.0010 [0.0007, 0.0016] | 0.4804 | +0.0% |
| Logistic regression | 0.0452 [0.0429, 0.0479] | 0.0086 [0.0081, 0.0092] | 0.0011 [0.0009, 0.0016] | 0.8135 | +18.9% |
| XGBoost (shipped) | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0078, 0.0090] | 0.0003 [0.0002, 0.0008] | 0.8220 | +21.7% |

### Paired log loss differences

Negative means XGBoost is better. Same resampled matches for both models.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| XGBoost vs logistic regression | -0.00155 [-0.00175, -0.00135] | yes |
| XGBoost vs base rate | -0.01212 [-0.01292, -0.01130] | yes |

### Calibration (XGBoost, equal-count bins)

![calibration](scores_calibration.png)

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 83008 | 0.00091 | 0.00119 [0.00098, 0.00145] |
| 2 | 83008 | 0.00144 | 0.00155 [0.00131, 0.00185] |
| 3 | 83008 | 0.00198 | 0.00205 [0.00176, 0.00238] |
| 4 | 83008 | 0.00263 | 0.00273 [0.00240, 0.00311] |
| 5 | 83008 | 0.00350 | 0.00346 [0.00308, 0.00388] |
| 6 | 83008 | 0.00474 | 0.00483 [0.00438, 0.00533] |
| 7 | 83008 | 0.00652 | 0.00719 [0.00664, 0.00779] |
| 8 | 83008 | 0.00938 | 0.00931 [0.00868, 0.00999] |
| 9 | 83007 | 0.01462 | 0.01461 [0.01382, 0.01545] |
| 10 | 83007 | 0.05385 | 0.05255 [0.05105, 0.05409] |

Per-fold XGBoost log loss: 0.04251, 0.04062, 0.04253, 0.04631, 0.04617.

## P(concede within the horizon)

Base rate 0.0024 over 830078 actions. Skill is the log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0169 [0.0159, 0.0180] | 0.0024 [0.0022, 0.0026] | 0.0002 [0.0002, 0.0004] | 0.4827 | +0.0% |
| Logistic regression | 0.0142 [0.0133, 0.0152] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0005] | 0.8351 | +16.0% |
| XGBoost (shipped) | 0.0138 [0.0129, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0001 [0.0001, 0.0003] | 0.8429 | +18.4% |

### Paired log loss differences

Negative means XGBoost is better. Same resampled matches for both models.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| XGBoost vs logistic regression | -0.00041 [-0.00053, -0.00031] | yes |
| XGBoost vs base rate | -0.00312 [-0.00346, -0.00281] | yes |

### Calibration (XGBoost, equal-count bins)

![calibration](concedes_calibration.png)

| Bin | n | Mean predicted | Observed [95% Wilson] |
|---|---|---|---|
| 1 | 83008 | 0.00021 | 0.00022 [0.00014, 0.00034] |
| 2 | 83008 | 0.00031 | 0.00060 [0.00046, 0.00079] |
| 3 | 83008 | 0.00041 | 0.00047 [0.00034, 0.00064] |
| 4 | 83008 | 0.00052 | 0.00060 [0.00046, 0.00079] |
| 5 | 83008 | 0.00065 | 0.00076 [0.00059, 0.00097] |
| 6 | 83008 | 0.00083 | 0.00086 [0.00068, 0.00108] |
| 7 | 83008 | 0.00109 | 0.00124 [0.00102, 0.00150] |
| 8 | 83008 | 0.00154 | 0.00155 [0.00131, 0.00185] |
| 9 | 83007 | 0.00269 | 0.00246 [0.00214, 0.00282] |
| 10 | 83007 | 0.01582 | 0.01534 [0.01452, 0.01619] |

Per-fold XGBoost log loss: 0.01476, 0.01270, 0.01412, 0.01395, 0.01345.

## Learning curve

Held-out log loss of the boosted model on one fold, against the number of training matches (mean over random subsets, SD in brackets).

![learning curve](learning_curve.png)

| Matches | Scores | Concedes |
|---|---|---|
| 30 | 0.04474 (0.00045) | 0.01592 (0.00012) |
| 75 | 0.04397 (0.00021) | 0.01563 (0.00009) |
| 150 | 0.04292 (0.00021) | 0.01527 (0.00004) |
| 226 | 0.04267 (0.00014) | 0.01486 (0.00002) |
| 301 | 0.04251 (0.00000) | 0.01476 (0.00000) |

## Reliability against xT

Split-half reliability across 294 outfield players with at least the minutes bar in both halves (matches numbered by date; odd against even). The season column steps r up with Spearman-Brown.

| Metric | Half-split r [95% CI] | Season r |
|---|---|---|
| VAEP per 90 (all actions) | 0.190 [0.052, 0.322] | 0.320 |
| VAEP per 90 (passes and carries) | 0.771 [0.708, 0.825] | 0.871 |
| xT added per 90 (passes and carries) | 0.882 [0.850, 0.911] | 0.937 |

Paired differences in r (players resampled together):

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| vaep minus xt_added | -0.692 [-0.820, -0.559] | yes |
| vaep_pass_carry minus xt_added | -0.111 [-0.161, -0.064] | yes |

## Does the value track results?

Team-match VAEP totals against goal difference over 760 team-matches: r = 0.679 [0.644, 0.713].

## Mean value per action type (per 1000 actions)

| Type | Group | n | Success | VAEP | Offensive | Defensive |
|---|---|---|---|---|---|---|
| pass | pass | 322446 | 79.0% | +1.03 | +0.78 | +0.25 |
| cross | pass | 8714 | 28.0% | +17.06 | +17.46 | -0.40 |
| corner | pass | 4107 | 43.0% | -2.37 | -1.36 | -1.01 |
| free_kick | pass | 9149 | 63.7% | +8.51 | +8.98 | -0.47 |
| throw_in | pass | 17502 | 81.8% | +2.97 | +3.36 | -0.39 |
| goal_kick | pass | 6341 | 49.7% | +1.35 | +2.68 | -1.33 |
| carry | carry | 276949 | 100.0% | +1.52 | +1.42 | +0.10 |
| take_on | dribble | 13721 | 58.7% | -2.59 | -1.15 | -1.44 |
| shot | shot | 9817 | 9.3% | +32.43 | +33.07 | -0.63 |
| shot_penalty | shot | 91 | 81.3% | -47.59 | -46.83 | -0.75 |
| tackle | defend | 15445 | 60.2% | -1.60 | -0.38 | -1.22 |
| interception | defend | 8920 | 62.0% | -2.00 | +0.34 | -2.34 |
| clearance | defend | 21645 | 100.0% | +1.24 | +0.16 | +1.08 |
| block | defend | 14839 | 100.0% | -1.69 | +1.34 | -3.03 |
| recovery | defend | 40943 | 100.0% | +8.10 | +5.03 | +3.07 |
| keeper | other | 11748 | 91.6% | +1.32 | +0.50 | +0.83 |
| foul | other | 9512 | 88.8% | -10.36 | +1.85 | -12.21 |
| bad_touch | other | 21344 | 0.0% | -17.26 | -13.34 | -3.91 |
| aerial_lost | defend | 16845 | 0.0% | +2.89 | +0.37 | +2.52 |
