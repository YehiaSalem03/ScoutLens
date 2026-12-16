"""Shot feature encoding shared by training, the exported spec and the TypeScript evaluator.

Design position: ONE ordered feature spec (FEATURE_SPEC) is the contract. Python encodes with
it for training, and `coefficients.json` carries it verbatim so the Node evaluator
(data/pipeline/src/apply-models/xg.ts) re-encodes a shot with the same rules. The ONNX
XGBoost model consumes the same vector. A second hand-written encoder would drift silently
(a swapped one-hot column gives plausible-looking xG), which is the failure the parity test
exists to catch, so it is generated from this spec rather than repeated.

Geometry is StatsBomb's 120 x 80 frame, shooter in the acting team's frame (attacking
left to right), goal mouth on x = 120 between y = 36 and y = 44.
"""
from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

PITCH_LENGTH = 120.0
GOAL_CENTRE_Y = 40.0
GOAL_HALF_WIDTH_YARDS = 4.0  # posts at y = 36 and 44 (StatsBomb spec: 8-yard goal)

BODY_PART_LEVELS = ["Right Foot", "Left Foot", "Head", "Other"]
SHOT_TYPE_LEVELS = ["Open Play", "Free Kick"]  # Corner (1 shot) and Penalty fall to the baseline
# NULL assist_type means "no key pass" (an individual effort), so it is the all-zero baseline.
ASSIST_TYPE_LEVELS = [
    "Regular Play",
    "Cross",
    "Corner",
    "Through Ball",
    "Free Kick",
    "Recovery",
    "Throw-in",
    "Cut-back",
    "Switch",
]

# Numeric features. `impute` fills a NULL (set from the training median in build_spec); the
# freeze-frame features share one `ff_missing` flag because StatsBomb either has the frame or not.
NUMERIC_FEATURES = [
    "distance",
    "angle",
    "defenders_in_cone",
    "gk_distance",
    "gk_off_line",
    "ff_missing",
    "first_time",
    "under_pressure",
]
FREEZE_FRAME_FEATURES = ["defenders_in_cone", "gk_distance", "gk_off_line"]
# v2 shot flags (StatsBomb shot details, kept by the standardise step). Which of them a model uses is
# the `features.flags` list in configs/xg.yaml, so v1 is simply the empty list.
FLAG_FEATURES = ["one_on_one", "follows_dribble", "deflected"]


# Plain labels for the per-shot explanation, keyed by feature group (the name before "=").
GROUP_LABELS = {
    "distance": "Distance to goal",
    "angle": "Shooting angle",
    "defenders_in_cone": "Defenders in the way",
    "gk_distance": "Goalkeeper distance",
    "gk_off_line": "Goalkeeper off his line",
    "ff_missing": "No freeze-frame data",
    "first_time": "First-time shot",
    "under_pressure": "Under pressure",
    "one_on_one": "One-on-one",
    "follows_dribble": "Straight after a dribble",
    "deflected": "Deflected",
    "body_part": "Body part",
    "shot_type": "Shot type",
    "assist_type": "Kind of assist",
}


def goal_distance(x: float, y: float) -> float:
    """Distance in yards from the shot to the centre of the goal mouth."""
    return math.hypot(PITCH_LENGTH - x, y - GOAL_CENTRE_Y)


def goal_angle(x: float, y: float) -> float:
    """Angle in radians the goal mouth subtends at the shot (0..pi).

    tan(a) = 8 dx / (dx^2 + dy^2 - 16); atan2 keeps it defined on and behind the goal line.
    """
    dx = PITCH_LENGTH - x
    dy = y - GOAL_CENTRE_Y
    w = GOAL_HALF_WIDTH_YARDS
    return math.atan2(2 * w * dx, dx * dx + dy * dy - w * w)


def feature_names(flags: list[str] | None = None) -> list[str]:
    return (
        list(NUMERIC_FEATURES)
        + list(flags or [])
        + [f"body_part={v}" for v in BODY_PART_LEVELS]
        + [f"shot_type={v}" for v in SHOT_TYPE_LEVELS]
        + [f"assist_type={v}" for v in ASSIST_TYPE_LEVELS]
    )


def build_spec(train: pd.DataFrame, flags: list[str] | None = None) -> dict[str, Any]:
    """The serialisable encoding contract; imputation values come from TRAINING rows only."""
    flags = list(flags or [])
    unknown = [f for f in flags if f not in FLAG_FEATURES]
    if unknown:
        raise ValueError(f"unknown shot flags {unknown}; known: {FLAG_FEATURES}")
    impute = {
        name: float(train[name].median()) if train[name].notna().any() else 0.0
        for name in FREEZE_FRAME_FEATURES
    }
    return {
        "feature_names": feature_names(flags),
        "numeric": NUMERIC_FEATURES + flags,
        "flags": flags,
        "impute": impute,
        "categorical": {
            "body_part": BODY_PART_LEVELS,
            "shot_type": SHOT_TYPE_LEVELS,
            "assist_type": ASSIST_TYPE_LEVELS,
        },
        "geometry": {
            "pitch_length": PITCH_LENGTH,
            "goal_centre_y": GOAL_CENTRE_Y,
            "goal_half_width": GOAL_HALF_WIDTH_YARDS,
        },
    }


def encode(df: pd.DataFrame, spec: dict[str, Any]) -> np.ndarray:
    """Encode shot rows into the float64 matrix both models consume (column order = spec).

    XGBoost and ONNX take it cast to float32; the cast is the same one the Node side applies.
    """
    n = len(df)
    impute = spec["impute"]
    xs = df["x"].to_numpy(dtype=float)
    ys = df["y"].to_numpy(dtype=float)
    cols: dict[str, np.ndarray] = {
        "distance": np.array([goal_distance(a, b) for a, b in zip(xs, ys)]),
        "angle": np.array([goal_angle(a, b) for a, b in zip(xs, ys)]),
        "first_time": df["first_time"].fillna(False).astype(float).to_numpy(),
        "under_pressure": df["under_pressure"].fillna(False).astype(float).to_numpy(),
    }
    for name in spec.get("flags", []):
        cols[name] = df[name].fillna(False).astype(float).to_numpy()
    cols["ff_missing"] = df["gk_distance"].isna().to_numpy().astype(float)
    for name in FREEZE_FRAME_FEATURES:
        cols[name] = df[name].astype(float).fillna(impute[name]).to_numpy()
    out = np.zeros((n, len(spec["feature_names"])), dtype=np.float64)
    for j, name in enumerate(spec["feature_names"]):
        if name in cols:
            out[:, j] = cols[name]
        else:
            field, level = name.split("=", 1)
            out[:, j] = (df[field] == level).to_numpy().astype(float)
    return out
