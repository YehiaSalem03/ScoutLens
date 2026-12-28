"""xGOT features: the xG v2 shot features plus where the shot crossed the goal line.

Design position: placement is entered as a small polynomial in two numbers (distance from the
goal's centre across the goal, and height), so the model stays a plain logistic regression whose
coefficients the Node pipeline can apply. About 3,000 on-target shots is too few for boosting to
earn its keep, and a spline basis would need its own Node encoder; a quadratic surface is enough to
express "far corner, low" without one.

Units: StatsBomb's end_z is in the pitch's own yards (goal height 2.67, i.e. 8 ft); the check lives
in tests/test_xgot.py and in the model card.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from ml.xg.features import GOAL_CENTRE_Y, build_spec, encode

PLACEMENT = ["dy", "dy2", "z", "z2", "dyz"]
GOAL_HEIGHT_YARDS = 2.67


def placement_columns(end_y: np.ndarray, end_z: np.ndarray) -> dict[str, np.ndarray]:
    dy = np.abs(end_y - GOAL_CENTRE_Y)
    return {"dy": dy, "dy2": dy * dy, "z": end_z, "z2": end_z * end_z, "dyz": dy * end_z}


def on_target(df: pd.DataFrame, outcomes: list[str]) -> pd.DataFrame:
    """Non-penalty shots that were on target and carry a 3D end location."""
    keep = df["outcome"].isin(outcomes) & ~df["is_penalty"] & df["end_y"].notna() & df["end_z"].notna()
    return df[keep]


def build_xgot_spec(train: pd.DataFrame, flags: list[str]) -> dict[str, Any]:
    spec = build_spec(train, flags)
    spec["feature_names"] = spec["feature_names"] + PLACEMENT
    spec["numeric"] = spec["numeric"] + PLACEMENT
    return spec


def encode_xgot(df: pd.DataFrame, spec: dict[str, Any], with_placement: bool = True) -> np.ndarray:
    names = [n for n in spec["feature_names"] if n not in PLACEMENT]
    base = encode(df, {**spec, "feature_names": names})
    if not with_placement:
        return base
    cols = placement_columns(df["end_y"].to_numpy(dtype=float), df["end_z"].to_numpy(dtype=float))
    return np.hstack([base, np.column_stack([cols[k] for k in PLACEMENT])])
