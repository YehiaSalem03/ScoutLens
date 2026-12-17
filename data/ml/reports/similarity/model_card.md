# Model card: Similar players (retrieval benchmark)

Question: when a season is cut into two halves, does the similarity ranking find the same player's other half among all the players of the position group? Verdict: Noise-whitened cosine ships (not distinguishable from Noise-whitened distance (paired intervals include zero) and keeps the cosine score the page shows).

## Model details

- 8 scorers are compared; the learned ones (PCA whitening, Mahalanobis, noise whitening) are fitted on players outside the query's fold only (5 folds).
- Noise whitening weights dimensions by how steady they are for the same player: it divides the vector by the square root of the covariance of a player's own half-to-half differences (Ledoit-Wolf shrinkage).
- Decision rule: a candidate qualifies when its paired difference to the baseline excludes zero at recall@1 and recall@5 in the right direction; the qualifier with the best recall@5 ships, unless a candidate that keeps the page's cosine score is not distinguishable from it; with no qualifier the baseline stays.
- Shipped variant id: sim-nwc-dc8c6e5a.

## Intended use

- Choosing the ranking behind the Similar page and showing how well it finds a player again.
- Not a claim that two different players are alike: retrieving the same player measures consistency, which is necessary for a good ranking, not sufficient.

## Data

- Scope pl1516: Premier League 2015/16 only. Halves are the odd and even matches of each player's season, by date.
- Vectors are the pipeline's per-90 z vectors, recomputed per half (the season vectors are reproduced to 1e-14).

## Retrieval of the same player's other half-season

642 queries from 321 player-seasons with at least 450 minutes in each half; chance is recall@1 0.019 and recall@5 0.093. Intervals resample players (1000 draws). Paired columns are the difference to Weighted cosine (shipped before) on the same resamples; * means the interval excludes zero.

| Candidate | recall@1 | recall@5 | paired recall@1 | paired recall@5 | MRR |
|---|---|---|---|---|---|
| Weighted cosine (shipped before) | 0.305 [0.260, 0.350] | 0.618 [0.570, 0.665] | baseline | baseline | 0.455 |
| Cosine, no weights | 0.301 [0.257, 0.347] | 0.642 [0.593, 0.690] | -0.005 [-0.028, +0.017] | +0.023 [+0.000, +0.047] | 0.454 |
| Euclidean distance | 0.310 [0.268, 0.354] | 0.648 [0.603, 0.695] | +0.005 [-0.030, +0.042] | +0.030 [-0.009, +0.065] | 0.462 |
| Cosine times length ratio | 0.288 [0.246, 0.330] | 0.665 [0.618, 0.712] | -0.017 [-0.058, +0.020] | +0.047 [+0.014, +0.078] * | 0.458 |
| PCA-whitened cosine | 0.240 [0.201, 0.284] | 0.531 [0.480, 0.581] | -0.065 [-0.103, -0.028] * | -0.087 [-0.131, -0.045] * | 0.381 |
| Mahalanobis distance | 0.248 [0.209, 0.285] | 0.547 [0.505, 0.595] | -0.058 [-0.098, -0.016] * | -0.072 [-0.114, -0.030] * | 0.383 |
| Noise-whitened distance | 0.347 [0.305, 0.391] | 0.698 [0.656, 0.743] | +0.042 [+0.006, +0.079] * | +0.079 [+0.040, +0.115] * | 0.501 |
| Noise-whitened cosine | 0.355 [0.308, 0.403] | 0.690 [0.645, 0.735] | +0.050 [+0.020, +0.081] * | +0.072 [+0.044, +0.101] * | 0.509 |

## Recall by position group (recall@1 / recall@5)

Point estimates only: a group has 27 to 76 players, too few for an interval to say much.

| Candidate | GK | CB | FB | DM_CM | AM_W | ST |
|---|---|---|---|---|---|---|
| Weighted cosine (shipped before) | 0.09 / 0.54 | 0.24 / 0.54 | 0.32 / 0.65 | 0.36 / 0.69 | 0.42 / 0.69 | 0.19 / 0.47 |
| Cosine, no weights | 0.09 / 0.56 | 0.24 / 0.58 | 0.31 / 0.69 | 0.35 / 0.68 | 0.42 / 0.70 | 0.19 / 0.53 |
| Euclidean distance | 0.28 / 0.61 | 0.27 / 0.62 | 0.29 / 0.64 | 0.33 / 0.71 | 0.39 / 0.69 | 0.21 / 0.53 |
| Cosine times length ratio | 0.19 / 0.56 | 0.27 / 0.60 | 0.33 / 0.68 | 0.31 / 0.73 | 0.32 / 0.73 | 0.22 / 0.58 |
| PCA-whitened cosine | 0.11 / 0.65 | 0.22 / 0.47 | 0.21 / 0.46 | 0.23 / 0.55 | 0.37 / 0.58 | 0.18 / 0.51 |
| Mahalanobis distance | 0.28 / 0.65 | 0.22 / 0.52 | 0.23 / 0.52 | 0.25 / 0.54 | 0.27 / 0.57 | 0.25 / 0.54 |
| Noise-whitened distance | 0.26 / 0.61 | 0.27 / 0.61 | 0.33 / 0.75 | 0.36 / 0.69 | 0.47 / 0.80 | 0.29 / 0.64 |
| Noise-whitened cosine | 0.09 / 0.56 | 0.24 / 0.62 | 0.35 / 0.75 | 0.41 / 0.69 | 0.51 / 0.77 | 0.32 / 0.64 |

## Learning curve: recall@5 against players used to fit

Learned candidates are fitted on a share of the players outside the query's fold; the baseline has nothing to fit.

| Candidate | 11 players | 21 players | 32 players | 43 players |
|---|---|---|---|---|
| Weighted cosine (shipped before) | 0.618 (sd 0.000) | 0.618 (sd 0.000) | 0.618 (sd 0.000) | 0.618 (sd 0.000) |
| Noise-whitened cosine | 0.657 (sd 0.010) | 0.673 (sd 0.003) | 0.680 (sd 0.004) | 0.690 (sd 0.000) |

## Sensitivity to the minutes bar

| Minutes per half | Players | Baseline recall@5 | Shipped recall@5 | Paired difference |
|---|---|---|---|---|
| 450 | 321 | 0.618 | 0.690 | +0.072 [+0.044, +0.101] * |
| 225 | 332 | 0.607 | 0.670 | +0.063 [+0.033, +0.093] * |
| 700 | 250 | 0.722 | 0.776 | +0.054 [+0.024, +0.088] * |

## Figures

![Recall by candidate](recall.png)
![Learning curve](learning_curve.png)

## Limitations

- The noise-whitened cosine candidate was added after a first run showed the Mahalanobis form of noise whitening winning, because the page's score is a cosine; eight candidates were compared in all, so the paired intervals are not corrected for multiple comparisons.
- One league-season: 321 player-seasons across six position groups. Intervals are wide for single groups.
- Retrieval of the same player rewards stable, distinctive profiles; it does not check that neighbours are good scouting matches. The usable check of a neighbour is the shared-strengths explanation on the page.
- Half-season vectors are noisier than season vectors, so absolute recall understates what the page achieves; the comparison between candidates is the point.
- The neural embedding candidate in the plan is not run: with about 60 players per group there is nothing to train on that a covariance estimate does not already capture.
- The whitening matrix is fitted on this season's players and applied to the same players; the benchmark's cross-fitting is what supports the claim, not the in-sample ranking.

## Licence and ethics

- Aggregate numbers only; no player rows or vectors are committed.
