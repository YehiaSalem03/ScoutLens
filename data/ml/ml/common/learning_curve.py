"""Learning curves: held-out score against the number of training matches.

Design position: the curve answers "is one season enough?". If it is still falling at 100% of the
training matches, more data would help; if it is flat, the model (or the features) is the limit.
Subsets are drawn by match, several times, so the spread is visible too.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
import pandas as pd


def learning_curve(
    fit_predict: Callable[[pd.DataFrame], np.ndarray],
    score: Callable[[np.ndarray], float],
    train: pd.DataFrame,
    fractions: Sequence[float],
    repeats: int,
    seed: int,
    group_col: str = "match_id",
) -> list[dict[str, Any]]:
    """Mean and SD of `score(fit_predict(train subset))` for each fraction of the training matches.

    `fit_predict` trains on the subset it is given and returns predictions for a FIXED held-out set;
    `score` turns those predictions into one number. Full fraction is run once (it has no spread).
    """
    matches = np.sort(train[group_col].unique())
    rows = []
    for frac in fractions:
        n_match = max(2, round(len(matches) * frac))
        reps = 1 if frac >= 1.0 else repeats
        values = []
        for r in range(reps):
            rng = np.random.default_rng([seed, int(round(frac * 1000)), r])
            keep = set(rng.choice(matches, size=n_match, replace=False)) if frac < 1.0 else set(matches)
            subset = train[train[group_col].isin(keep)]
            values.append(score(fit_predict(subset)))
        rows.append(
            {
                "fraction": float(frac),
                "n_matches": int(n_match),
                "n_rows": int(len(subset)),
                "mean": float(np.mean(values)),
                "sd": float(np.std(values, ddof=1)) if len(values) > 1 else 0.0,
            }
        )
    return rows
