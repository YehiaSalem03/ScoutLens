"""Experiment tracking with MLflow, into a local file store that git ignores.

Design position: tracking is a convenience for the person running the models, never a
requirement. When mlflow is not installed, or SCOUTLENS_NO_TRACKING is set, every call is a
no-op, so tests and CI run the same code path without it. Only summary tables are committed
(the model cards); `data/ml/mlruns/` is gitignored.
"""

from __future__ import annotations

import os
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from .config import ML_ROOT

TRACKING_DIR = ML_ROOT / "mlruns"


def tracking_enabled() -> bool:
    if os.environ.get("SCOUTLENS_NO_TRACKING"):
        return False
    try:
        import mlflow  # noqa: F401
    except ImportError:
        return False
    return True


@contextmanager
def track_run(
    experiment: str,
    run_name: str,
    params: Mapping[str, Any] | None = None,
    store: Path | None = None,
) -> Iterator[Any]:
    """Yield a `log(metrics)` function; it does nothing when tracking is off."""
    if not tracking_enabled():
        yield lambda metrics, step=None: None
        return
    # MLflow 3 calls the plain-folder store "maintenance mode"; it is still the right fit for a
    # single-person, gitignored store, so opt in explicitly.
    os.environ.setdefault("MLFLOW_ALLOW_FILE_STORE", "true")
    os.environ.setdefault("MLFLOW_DISABLE_AGENT_HINT", "1")
    import mlflow

    mlflow.set_tracking_uri((store or TRACKING_DIR).resolve().as_uri())
    mlflow.set_experiment(experiment)
    with mlflow.start_run(run_name=run_name):
        if params:
            mlflow.log_params({k: str(v)[:250] for k, v in params.items()})

        def log(metrics: Mapping[str, float], step: int | None = None) -> None:
            clean = {k: float(v) for k, v in metrics.items() if v == v}
            mlflow.log_metrics(clean, step=step)

        yield log
