# Speed on the ball in the similarity score

Same-player retrieval on 294 outfield players (goalkeepers have no figure):
how often a player's other half-season is found from one half, with the noise-whitened score
alone and with speed on the ball beside it.

| | without speed | with speed | difference (95% interval) |
|---|---|---|---|
| recall@1 | 0.393 | 0.401 | +0.009 (-0.010 to +0.031) |
| recall@5 | 0.699 | 0.706 | +0.007 (-0.014 to +0.027) |

Both intervals include zero, so speed neither clearly helps nor hurts finding a player again.
It is in the score because pace is part of how a player plays, and the page says that it counts.

## By position

| group | players | without a figure | recall@1 without, with | recall@5 without, with |
|---|---|---|---|---|
| CB | 60 | 0 | 0.258, 0.258 | 0.592, 0.600 |
| FB | 56 | 3 | 0.375, 0.402 | 0.777, 0.759 |
| DM_CM | 66 | 2 | 0.371, 0.394 | 0.682, 0.705 |
| AM_W | 76 | 0 | 0.539, 0.546 | 0.776, 0.776 |
| ST | 36 | 6 | 0.375, 0.347 | 0.625, 0.653 |

## Other weights, for reference

The multiple of the dimension. 0 is no speed and 1 is what the API does; none was picked from this table.

| | 0.0 | 0.5 | 1.0 | 1.5 | 2.0 |
|---|---|---|---|---|---|
| recall@1 | 0.393 | 0.398 | 0.401 | 0.388 | 0.379 |
| recall@5 | 0.699 | 0.702 | 0.706 | 0.702 | 0.679 |
