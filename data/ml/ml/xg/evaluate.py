"""xG evaluation entry points over the shared harness (ml/common).

Design position: the report carries aggregates only (metrics and per-bin means), never
shot rows, so it can be committed without redistributing StatsBomb data (licence posture,
docs/DATA_LICENCES.md). StatsBomb's xG is a benchmark here, not a feature: it is never an
input to any model.
"""

from __future__ import annotations

from typing import Any

import numpy as np

from ml.common.evaluate import DEFAULT_BINS, calibration_table, core_metrics, evaluate_models

metrics = core_metrics


def evaluate_all(y: np.ndarray, preds: dict[str, np.ndarray], bins: int = DEFAULT_BINS) -> dict[str, Any]:
    """The v1 result shape (`n_shots`, per-model metrics and calibration) that methods.json reads."""
    result = evaluate_models(y, preds, bins)
    result["n_shots"] = result.pop("n_rows")
    return result


__all__ = ["calibration_table", "evaluate_all", "metrics"]
