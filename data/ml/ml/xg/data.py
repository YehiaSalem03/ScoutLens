"""Shot loading and the match-level split.

Design position: the split is by MATCH, never by shot. Shots in one match share a game
state, a keeper and a defensive set-up, so a shot-level split leaks and flatters the held-out
score. Penalties are removed here and given a constant elsewhere because their xG does not
depend on geometry (pipeline plan D8).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.common.config import load_config


def load_shots(parquet_path: str | Path) -> pd.DataFrame:
    return pd.read_parquet(parquet_path)


def split_by_match(
    df: pd.DataFrame, seed: int | None = None, cfg: dict[str, Any] | None = None
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """(train, valid, test) with disjoint match_id sets; deterministic for a given seed.

    Fractions and the default seed come from the `split` block of configs/xg.yaml.
    """
    split = (cfg or load_config("xg"))["split"]
    seed = split["seed"] if seed is None else seed
    matches = np.sort(df["match_id"].unique())
    rng = np.random.default_rng(seed)
    rng.shuffle(matches)
    n_test = max(1, round(len(matches) * split["test_fraction"]))
    n_valid = max(1, round((len(matches) - n_test) * split["valid_fraction_of_train"]))
    test_ids = set(matches[:n_test])
    valid_ids = set(matches[n_test : n_test + n_valid])
    mid = df["match_id"]
    test = df[mid.isin(test_ids)]
    valid = df[mid.isin(valid_ids)]
    train = df[~mid.isin(test_ids | valid_ids)]
    return train, valid, test


def penalty_rate(df: pd.DataFrame) -> float:
    """Empirical penalty conversion in the given (training) rows."""
    pens = df[df["is_penalty"]]
    return float(pens["is_goal"].mean()) if len(pens) else float("nan")


def open_play_and_set_pieces(df: pd.DataFrame) -> pd.DataFrame:
    """Everything the geometric model is trained and scored on (penalties excluded)."""
    return df[~df["is_penalty"]]
