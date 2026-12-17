# Model card: Player roles (k-means, stability and soft membership)

Roles are k-means clusters of each position group's per-90 z vectors, labelled by a person from the centroid profiles. This card measures how much to trust them: whether the same roles come back from a different sample, and how many players sit between two roles.

## Model details

- Fit: seeded k-means per position group, k chosen by silhouette from 3 to 6 with at least 6 players per role (roles id of a fit on today's vectors: roles-164d41cd; committed: roles-d7872180).
- Stability: 200 refits on random 80% subsamples; every player gets the role of the nearest subsample centroid, compared with the full-data roles by the adjusted Rand index (1 = identical partition, 0 = chance). The interval is the 5th to 95th percentile over refits.
- Reference: the same procedure on 40 subsamples of Gaussian noise with each group's mean and covariance, so an ARI can be read against what data without roles gives.
- Soft roles: a diag-covariance Gaussian mixture at the chosen k, components matched one-to-one to the k-means roles. Each player gets a share per role; the figures below are group aggregates.
- Shipped: the hard roles only (profile header, tables, Similar). The soft shares are not stored or shown.

## Intended use

- Reading a role label as a convenient description of a region of the data, not as a category a player belongs to.
- Not for ranking players or for claims about a player's 'true' position.

## Data

- Scope pl1516: Premier League 2015/16, player-seasons with a published per-90 vector (332 in all).

## Stability of the roles

ARI of subsample refits against the committed roles (mean and 5th to 95th percentile). 'Same k' is the share of subsamples whose silhouette picks the same k. 'Noise ARI' is the same measure on data with no roles. 'Seed ARI' compares other random starts on the full data. Noise data that form one elongated cloud (few or strongly correlated dimensions) still split the same way each time, so read the ARI against the noise column, not against zero.

| Group | Players | k | Silhouette | ARI | Same k | Noise ARI | Seed ARI |
|---|---|---|---|---|---|---|---|
| GK | 27 | 3 | 0.37 | 0.90 [0.62, 1.00] | 100% | 0.91 [0.61, 1.00] | 1.00 |
| CB | 62 | 3 | 0.15 | 0.71 [0.36, 0.94] | 89% | 0.31 [0.20, 0.55] | 0.82 |
| FB | 59 | 3 | 0.16 | 0.64 [0.28, 0.92] | 86% | 0.54 [0.21, 0.77] | 0.73 |
| DM_CM | 67 | 3 | 0.20 | 0.59 [0.27, 0.87] | 96% | 0.58 [0.29, 0.89] | 0.73 |
| AM_W | 80 | 5 | 0.16 | 0.47 [0.27, 0.73] | 30% | 0.95 [0.88, 1.00] | 0.77 |
| ST | 37 | 3 | 0.18 | 0.78 [0.49, 0.92] | 99% | 0.60 [0.27, 0.92] | 0.76 |

## Committed roles against a refit on today's vectors

The committed roles (roles-d7872180) were fitted on an earlier build's vectors, which have changed since; the pipeline applies their centroids to today's vectors. This is the ARI between that assignment and a fresh k-means fit on today's vectors.

| Group | Committed k | Refit k | ARI |
|---|---|---|---|
| GK | 3 | 3 | 1.00 |
| CB | 3 | 3 | 1.00 |
| FB | 3 | 3 | 1.00 |
| DM_CM | 3 | 3 | 1.00 |
| AM_W | 5 | 5 | 0.85 |
| ST | 3 | 3 | 0.84 |

## Soft membership (Gaussian mixture)

'Top share' is the mean membership of a player's best role. 'Mixed' is the share of players whose best role gets under 60%; 'secondary' the share with a second role at 30% or more. The BIC column is the k the mixture itself prefers.

| Group | Top share | Mixed | Secondary | Agrees with k-means | ARI vs k-means | BIC k |
|---|---|---|---|---|---|---|
| GK | 0.94 | 4% | 7% | 0.63 | 0.33 | 2 |
| CB | 0.98 | 2% | 2% | 0.61 | 0.35 | 2 |
| FB | 0.99 | 2% | 2% | 0.56 | 0.21 | 3 |
| DM_CM | 1.00 | 0% | 0% | 0.78 | 0.43 | 3 |
| AM_W | 1.00 | 0% | 0% | 0.91 | 0.82 | 3 |
| ST | 1.00 | 0% | 0% | 0.95 | 0.84 | 2 |

## Limitations

- 27 to 80 players per group: a few players moving changes a cluster. Treat a role as stable only where the ARI interval sits clearly above the noise reference.
- k-means assumes round clusters; a diagonal mixture assumes uncorrelated dimensions inside a role. Neither is true of football data, and the two methods disagree on the hardest groups, as the agreement column shows.
- Labels are human readings of the centroid profiles (docs/roles-validation.md); the stability numbers say nothing about whether a label is the right word.
- z-scores are pooled over one league-season, so roles describe players relative to the Premier League 2015/16.

## Licence and ethics

- Aggregate numbers only; no player rows, names or memberships are committed in this report.
