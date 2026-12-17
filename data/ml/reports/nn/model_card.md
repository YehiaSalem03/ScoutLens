# Model card: Neural action value (small transformer, benchmarked against boosted VAEP)

A small transformer over the last three actions and a context token that predicts the same two labels as VAEP (score and concede within the next 10 actions), trained on the same folds. It exists to answer one question: does deep learning help on one season of event data? Decision: XGBoost ships: the network is worse. Log-loss difference, network minus XGBoost: scoring +0.00066 [+0.00049, +0.00089], conceding +0.00031 [+0.00020, +0.00042]. Training took 9 times as long as the boosted models.

## Model details

- Model id `nn-transformer-not-shipped`. Not shipped: the product keeps the boosted VAEP models. The ONNX export is tested on synthetic data and runs only when the network wins.
- 47426 parameters: a linear map per action token, a context token for the period, clock and score, 2 pre-norm self-attention blocks (width 48, 4 heads), and a small head reading the current action, the context and the mean token. One trunk, two logits (multi-task).
- Training: AdamW with a one-cycle schedule, up to 24 epochs, early stopping on about one training match in 10 (never a test-fold match), fixed seeds, standardiser fitted on training matches only.
- Inputs are exactly the 117 numbers the boosted model reads, regrouped into tokens, so any difference comes from the architecture and not from extra information.

## Intended use

- A benchmark, to say with evidence whether a neural model earns its cost here. Not a replacement for the boosted VAEP unless the decision above says so.
- Not for scoring individual players on its own: it is a probability model for game states.

## Data

- StatsBomb Open Data, Premier League 2015/16 only (scope `pl1516`): 830078 actions in 380 matches.
- The folds, the labels and the actions are the VAEP ones (configs/vaep.yaml, ml/vaep).

## Out-of-fold metrics: scoring

95% cluster-bootstrap intervals. Skill: log-loss reduction against the base rate.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0558 [0.0531, 0.0591] | 0.0098 [0.0093, 0.0106] | 0.0010 [0.0007, 0.0017] | 0.4804 | +0.0% |
| Logistic regression | 0.0452 [0.0430, 0.0478] | 0.0086 [0.0081, 0.0092] | 0.0011 [0.0009, 0.0015] | 0.8135 | +18.9% |
| XGBoost (shipped VAEP) | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0079, 0.0089] | 0.0003 [0.0003, 0.0007] | 0.8220 | +21.7% |
| Transformer (this card) | 0.0443 [0.0420, 0.0468] | 0.0085 [0.0080, 0.0090] | 0.0003 [0.0003, 0.0008] | 0.8162 | +20.5% |
| Average of XGBoost and transformer | 0.0437 [0.0414, 0.0462] | 0.0084 [0.0079, 0.0090] | 0.0002 [0.0002, 0.0007] | 0.8232 | +21.7% |

## Out-of-fold metrics: conceding

Same layout.

| Model | Log loss | Brier | ECE | AUC | Skill |
|---|---|---|---|---|---|
| Base rate | 0.0169 [0.0160, 0.0181] | 0.0024 [0.0022, 0.0026] | 0.0002 [0.0002, 0.0004] | 0.4827 | +0.0% |
| Logistic regression | 0.0142 [0.0133, 0.0152] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0004] | 0.8351 | +16.0% |
| XGBoost (shipped VAEP) | 0.0138 [0.0129, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0001 [0.0001, 0.0003] | 0.8429 | +18.4% |
| Transformer (this card) | 0.0141 [0.0132, 0.0151] | 0.0023 [0.0022, 0.0025] | 0.0005 [0.0003, 0.0007] | 0.8419 | +16.6% |
| Average of XGBoost and transformer | 0.0138 [0.0128, 0.0148] | 0.0023 [0.0022, 0.0025] | 0.0003 [0.0002, 0.0005] | 0.8478 | +18.6% |

## Paired differences

Negative favours the first model. The rule uses the log-loss rows against XGBoost.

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

## Learning curve: scoring (held-out log loss)

One fold held out; models trained on a share of the other folds' matches.

| Matches | XGBoost | Network |
|---|---|---|
| 30 | 0.04448 (0.00005) | 0.04433 (0.00041) |
| 75 | 0.04393 (0.00029) | 0.04395 (0.00036) |
| 150 | 0.04292 (0.00029) | 0.04341 (0.00023) |
| 226 | 0.04273 (0.00013) | 0.04320 (0.00029) |
| 301 | 0.04251 (0.00000) | 0.04317 (0.00000) |

## Training cost

Seconds per fold on CPU (4 threads).

| Fold | XGBoost s | Network s | Epochs | Best validation loss |
|---|---|---|---|---|
| 0 | 17 | 150 | 9 | 0.03132 |
| 1 | 17 | 116 | 7 | 0.03353 |
| 2 | 16 | 165 | 10 | 0.03192 |
| 3 | 16 | 128 | 8 | 0.03293 |
| 4 | 16 | 145 | 8 | 0.03516 |

## Figures

![Scoring calibration](scores_calibration.png)
![Conceding calibration](concedes_calibration.png)
![Learning curves](learning_curve.png)

## Limitations

- One season, 380 matches. With the smallest training share the network scores 0.04433 against 0.04448 for XGBoost; with all training matches 0.04317 against 0.04251. A larger corpus could change the ranking; this card does not claim it would not.
- The hyperparameters of both models are fixed in the config and were not searched on these folds. A tuned network could do better.
- A sequence of three actions is short; the design follows VAEP so the comparison is like for like. Longer histories were not tried.
- Training seconds depend on the machine and thread count; read the ratio, not the absolute figure.

## Licence and ethics

- This card holds aggregate numbers only. No StatsBomb events, actions or player rows are committed (docs/DATA_LICENCES.md).
