# Model card: VAEP (possession value, gradient boosted)

Values every on-the-ball action by how much it changes the chance that its team scores, and the chance that it concedes, within the next 10 actions (Decroos et al., 2019). Two XGBoost classifiers, cross-fitted by match in 5 folds, so no action is valued by a model that saw its match. Against the best simpler model (logistic regression) the log-loss difference is -0.00155 [-0.00175, -0.00135] for scoring and -0.00041 [-0.00053, -0.00031] for conceding. On passes and carries, VAEP per 90 has a half-split reliability of 0.77 against 0.88 for xT (difference -0.111 [-0.161, -0.064]).

## Model details

- Model id `vaep-xgb-72ddebb5`: ten ONNX gradient-boosted classifiers (P(score) and P(concede), one per fold), scored in the data build with onnxruntime. Each match uses the model of its fold, so the shipped values are out of fold.
- Actions: SPADL-like (passes by restart, carries, take-ons, shots, penalties, tackles, interceptions, clearances, blocks, recoveries, keeper actions, fouls, bad touches, aerial losses); 117 features from the last three actions in the acting team's frame (type, result, body part, start and end, distance and angle to goal, gaps), the clock and the score.
- Value of an action = (P(score) after it minus the same team's P(score) before it) minus (P(concede) after it minus P(concede) before it). Before-values come from the previous action (swapped when possession changed), reset to 0 after a goal, a period change or a gap over 10 seconds; penalties and corners start from their observed scoring rate.
- Hyperparameters are fixed in configs/vaep.yaml (no search on these folds): 140 trees, depth 5, learning rate 0.08.

## Intended use

- Rate players on all of their actions, not only shots, and list the actions that moved a match most.
- Not a measure of a single action's quality in isolation: it rewards what followed in the next ten actions, so a good pass into a wasted chance is credited less than the same pass into a goal.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`): 830078 actions in 380 matches.
- Folds are a fixed hash of the match id. Labels and features never cross a match; label windows stop at the end of a period.

## Out-of-fold metrics: scoring

95% cluster-bootstrap intervals. Skill: log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0558 [0.0528, 0.0592] | 0.0098 [0.0092, 0.0106] | 0.0010 [0.0007, 0.0016] | 0.4804 | +0.0% |
| Logistic regression | 0.0452 [0.0429, 0.0479] | 0.0086 [0.0081, 0.0092] | 0.0011 [0.0009, 0.0016] | 0.8135 | +18.9% |
| XGBoost (shipped) | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0078, 0.0090] | 0.0003 [0.0002, 0.0008] | 0.8220 | +21.7% |

## Out-of-fold metrics: conceding

Same layout.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0169 [0.0159, 0.0180] | 0.0024 [0.0022, 0.0026] | 0.0002 [0.0002, 0.0004] | 0.4827 | +0.0% |
| Logistic regression | 0.0142 [0.0133, 0.0152] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0005] | 0.8351 | +16.0% |
| XGBoost (shipped) | 0.0138 [0.0129, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0001 [0.0001, 0.0003] | 0.8429 | +18.4% |

## Paired log-loss differences

XGBoost minus baseline on the same resampled matches. Negative is better.

| Comparison | Difference [95% CI] | Interval excludes zero |
|---|---|---|
| P(score within the horizon): XGBoost vs logistic regression | -0.00155 [-0.00175, -0.00135] | yes |
| P(score within the horizon): XGBoost vs base rate | -0.01212 [-0.01292, -0.01130] | yes |
| P(concede within the horizon): XGBoost vs logistic regression | -0.00041 [-0.00053, -0.00031] | yes |
| P(concede within the horizon): XGBoost vs base rate | -0.00312 [-0.00346, -0.00281] | yes |

## Learning curve (held-out log loss)

One fold held out; the boosted model trained on a share of the other folds' matches.

| Matches | Scores | Concedes |
|---|---|---|
| 30 | 0.04474 (0.00045) | 0.01592 (0.00012) |
| 75 | 0.04397 (0.00021) | 0.01563 (0.00009) |
| 150 | 0.04292 (0.00021) | 0.01527 (0.00004) |
| 226 | 0.04267 (0.00014) | 0.01486 (0.00002) |
| 301 | 0.04251 (0.00000) | 0.01476 (0.00000) |

## Reliability against xT

294 outfield players. Paired difference VAEP (all actions) minus xT: -0.692 [-0.820, -0.559].

| Metric | Half-split r [95% CI] | Season r |
|---|---|---|
| VAEP per 90 (all actions) | 0.190 [0.052, 0.322] | 0.320 |
| VAEP per 90 (passes and carries) | 0.771 [0.708, 0.825] | 0.871 |
| xT added per 90 (passes and carries) | 0.882 [0.850, 0.911] | 0.937 |

## Figures

![Scoring calibration](scores_calibration.png)
![Conceding calibration](concedes_calibration.png)
![Learning curve](learning_curve.png)

## Limitations

- A single season. The scoring learning curve moves +0.00015 between 226 and 301 training matches, so the curve is essentially flat.
- Goals are rare in a ten-action window (about 5%), so log loss gains are small in absolute terms; read the intervals, not only the point values.
- Values depend on the actions that follow, so players on teams that finish well look better; that is a property of VAEP, not a fix for it.
- The tracking-free design cannot see off-the-ball work. Team-match VAEP totals correlate 0.68 with goal difference.
- Own goals are credited to the team that benefits and charged as a bad touch to the player.

## Licence and ethics

- This card holds aggregate numbers only. No StatsBomb events, actions or player rows are committed (docs/DATA_LICENCES.md).
- Per-action values exist only in the local, uncommitted DuckDB build.
