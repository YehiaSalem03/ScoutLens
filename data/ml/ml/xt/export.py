"""Write the fitted grid for the pipeline.

Design position: the grid id is a content hash, so retraining on a bigger scope changes
`meta.xt_grid_id` and with it `data_version`, invalidating every cache and narration.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from .grid import GRID_L, GRID_W, PITCH_LENGTH, PITCH_WIDTH, XtFit


def grid_id(values: list[list[float]]) -> str:
    body = json.dumps({"l": GRID_L, "w": GRID_W, "v": values}, sort_keys=True).encode()
    return f"xt-{hashlib.sha256(body).hexdigest()[:8]}"


def grid_payload(fit: XtFit, scope: str, eps: float) -> dict:
    values = fit.grid.tolist()
    return {
        "grid_id": grid_id(values),
        "l": GRID_L,
        "w": GRID_W,
        "pitch": {"length": PITCH_LENGTH, "width": PITCH_WIDTH},
        "layout": "values[row][col]: row = y bin from y=0, col = x bin from the own goal line; flat index = row * l + col",
        "eps": eps,
        "iterations": fit.iterations,
        "scope": scope,
        "n_moves": fit.n_moves,
        "n_successful_moves": fit.n_successful_moves,
        "n_shots": fit.n_shots,
        "n_goals": fit.n_goals,
        "provenance": (
            f"value iteration (Singh 2019) over {fit.n_moves} passes and carries and {fit.n_shots} non-penalty shots "
            f"in the {scope} scope; failed moves add 0 (they reach no cell)"
        ),
        "values": values,
    }


def write_grid(exports_dir: Path, fit: XtFit, scope: str, eps: float) -> dict:
    exports_dir.mkdir(parents=True, exist_ok=True)
    payload = grid_payload(fit, scope, eps)
    (exports_dir / "xt_grid.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return payload
