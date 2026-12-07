# xG model evaluation

Held-out matches only (split by match, seeded). Numbers only: no shot rows.

- Scope: pl1516
- Shots (excl. penalties): train 6623, valid 1185, test 2009
- Matches: train 258, valid 46, test 76
- Penalty constant (empirical conversion, 61 training penalties): 0.787
- Shipped model (lowest held-out log loss among own models): **logistic_regression**

| Model | Log loss | Brier | AUC | Mean pred | Goal rate |
|---|---|---|---|---|---|
| logistic_regression | 0.2587 | 0.0732 | 0.7850 | 0.0950 | 0.0926 |
| xgboost | 0.2646 | 0.0743 | 0.7741 | 0.0939 | 0.0926 |
| statsbomb_xg | 0.2522 | 0.0699 | 0.7910 | 0.0913 | 0.0926 |

![calibration](calibration.png)

## Calibration: logistic_regression

| Bin | n | Mean predicted | Observed |
|---|---|---|---|
| 1 | 201 | 0.0158 | 0.0100 |
| 2 | 201 | 0.0266 | 0.0050 |
| 3 | 201 | 0.0352 | 0.0398 |
| 4 | 201 | 0.0446 | 0.0597 |
| 5 | 201 | 0.0552 | 0.0597 |
| 6 | 201 | 0.0691 | 0.0547 |
| 7 | 201 | 0.0863 | 0.0647 |
| 8 | 201 | 0.1133 | 0.0945 |
| 9 | 201 | 0.1633 | 0.1692 |
| 10 | 200 | 0.3413 | 0.3700 |

## Calibration: xgboost

| Bin | n | Mean predicted | Observed |
|---|---|---|---|
| 1 | 201 | 0.0303 | 0.0100 |
| 2 | 201 | 0.0323 | 0.0249 |
| 3 | 201 | 0.0359 | 0.0249 |
| 4 | 201 | 0.0436 | 0.0547 |
| 5 | 201 | 0.0532 | 0.0547 |
| 6 | 201 | 0.0743 | 0.0597 |
| 7 | 201 | 0.0958 | 0.0896 |
| 8 | 201 | 0.1178 | 0.0995 |
| 9 | 201 | 0.1667 | 0.1393 |
| 10 | 200 | 0.2903 | 0.3700 |

## Calibration: statsbomb_xg

| Bin | n | Mean predicted | Observed |
|---|---|---|---|
| 1 | 201 | 0.0106 | 0.0249 |
| 2 | 201 | 0.0214 | 0.0100 |
| 3 | 201 | 0.0290 | 0.0348 |
| 4 | 201 | 0.0375 | 0.0249 |
| 5 | 201 | 0.0465 | 0.0398 |
| 6 | 201 | 0.0580 | 0.0647 |
| 7 | 201 | 0.0753 | 0.0796 |
| 8 | 201 | 0.1010 | 0.1144 |
| 9 | 201 | 0.1591 | 0.1443 |
| 10 | 200 | 0.3758 | 0.3900 |
