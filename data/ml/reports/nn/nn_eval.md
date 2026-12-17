# Neural action value: benchmark against boosted VAEP

Same actions, labels and 5 match folds as the shipped VAEP; every prediction is out of fold. Aggregates only. Intervals are 95%, from a match-level cluster bootstrap (200 resamples of whole matches), and every model is scored on the same resamples.

- Scope: pl1516; 830078 actions in 380 matches; 117 features read as three action tokens and one context token.
- Network: 47426 parameters, 2 attention blocks of width 48, two outputs from one shared trunk.
- Rule, fixed before the run: the network ships only if the upper end of the 95% interval of (network minus XGBoost) is below zero for both targets.

Decision: XGBoost ships: the network is worse. Log-loss difference, network minus XGBoost: scoring +0.00066 [+0.00049, +0.00089], conceding +0.00031 [+0.00020, +0.00042].

## P(score within the horizon)

Base rate 0.0099. Skill is the log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0558 [0.0531, 0.0591] | 0.0098 [0.0093, 0.0106] | 0.0010 [0.0007, 0.0017] | 0.4804 | +0.0% |
| Logistic regression | 0.0452 [0.0430, 0.0478] | 0.0086 [0.0081, 0.0092] | 0.0011 [0.0009, 0.0015] | 0.8135 | +18.9% |
| XGBoost (shipped VAEP) | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0079, 0.0089] | 0.0003 [0.0003, 0.0007] | 0.8220 | +21.7% |
| Transformer (this card) | 0.0443 [0.0420, 0.0468] | 0.0085 [0.0080, 0.0090] | 0.0003 [0.0003, 0.0008] | 0.8162 | +20.5% |
| Average of XGBoost and transformer | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0079, 0.0090] | 0.0002 [0.0002, 0.0007] | 0.8232 | +21.7% |

Per-fold log loss, XGBoost: 0.04251, 0.04062, 0.04253, 0.04631, 0.04617.

Per-fold log loss, network: 0.04282, 0.04132, 0.04288, 0.04747, 0.04689.

![calibration](scores_calibration.png)

## P(concede within the horizon)

Base rate 0.0024. Skill is the log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0169 [0.0160, 0.0181] | 0.0024 [0.0022, 0.0026] | 0.0002 [0.0002, 0.0004] | 0.4827 | +0.0% |
| Logistic regression | 0.0142 [0.0133, 0.0152] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0004] | 0.8351 | +16.0% |
| XGBoost (shipped VAEP) | 0.0138 [0.0129, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0001 [0.0001, 0.0003] | 0.8429 | +18.4% |
| Transformer (this card) | 0.0141 [0.0132, 0.0151] | 0.0023 [0.0022, 0.0025] | 0.0005 [0.0003, 0.0007] | 0.8419 | +16.6% |
| Average of XGBoost and transformer | 0.0138 [0.0128, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0005] | 0.8478 | +18.6% |

Per-fold log loss, XGBoost: 0.01476, 0.01270, 0.01412, 0.01395, 0.01345.

Per-fold log loss, network: 0.01532, 0.01290, 0.01441, 0.01419, 0.01371.

![calibration](concedes_calibration.png)

## Paired differences

Negative favours the first model. Same resampled matches for both.

| Target | Comparison | Metric | Difference [95% CI] | Interval excludes zero |
|---|---|---|---|---|
| P(score within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | log loss | +0.00066 [+0.00049, +0.00089] | yes |
| P(score within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | brier | +0.00009 [+0.00007, +0.00011] | yes |
| P(score within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | ece | +0.00006 [-0.00012, +0.00023] | no |
| P(score within the horizon) | Transformer (this card) minus logistic regression | log loss | -0.00089 [-0.00110, -0.00070] | yes |
| P(score within the horizon) | Average of XGBoost and transformer minus xgboost (shipped vaep) | log loss | +0.00002 [-0.00006, +0.00013] | no |
| P(concede within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | log loss | +0.00031 [+0.00020, +0.00042] | yes |
| P(concede within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | brier | +0.00001 [-0.00000, +0.00002] | no |
| P(concede within the horizon) | Transformer (this card) minus xgboost (shipped vaep) | ece | +0.00036 [+0.00010, +0.00049] | yes |
| P(concede within the horizon) | Transformer (this card) minus logistic regression | log loss | -0.00010 [-0.00020, -0.00002] | yes |
| P(concede within the horizon) | Average of XGBoost and transformer minus xgboost (shipped vaep) | log loss | -0.00004 [-0.00009, +0.00001] | no |

## Learning curves

Held-out log loss on one fold against the number of training matches (mean of random subsets, SD in brackets).

![learning curve](learning_curve.png)

Scoring:

| Matches | XGBoost | Network |
|---|---|---|
| 30 | 0.04448 (0.00005) | 0.04433 (0.00041) |
| 75 | 0.04393 (0.00029) | 0.04395 (0.00036) |
| 150 | 0.04292 (0.00029) | 0.04341 (0.00023) |
| 226 | 0.04273 (0.00013) | 0.04320 (0.00029) |
| 301 | 0.04251 (0.00000) | 0.04317 (0.00000) |

Conceding:

| Matches | XGBoost | Network |
|---|---|---|
| 30 | 0.01593 (0.00017) | 0.01552 (0.00004) |
| 75 | 0.01564 (0.00012) | 0.01551 (0.00029) |
| 150 | 0.01525 (0.00005) | 0.01511 (0.00017) |
| 226 | 0.01485 (0.00002) | 0.01500 (0.00001) |
| 301 | 0.01476 (0.00000) | 0.01492 (0.00000) |

## Training cost

Wall-clock seconds on this machine's CPU (4 threads); XGBoost covers both targets. Mean: XGBoost 16 s, network 141 s (9 times as long, about 8.4 epochs).

| Fold | XGBoost s | Network s | Epochs | Best validation loss |
|---|---|---|---|---|
| 0 | 17 | 150 | 9 | 0.03132 |
| 1 | 17 | 116 | 7 | 0.03353 |
| 2 | 16 | 165 | 10 | 0.03192 |
| 3 | 16 | 128 | 8 | 0.03293 |
| 4 | 16 | 145 | 8 | 0.03516 |
