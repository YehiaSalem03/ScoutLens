"""Read the pipeline's exported z-vectors (Parquet) and their dimension names.

The pipeline writes `player_vectors.parquet` (comp_season, player_id, name, position_group,
minutes, z) and `vector_dims.json` ({group: [metric ids]}) next to its other Parquet files, so
Python never opens the DuckDB file or any StatsBomb JSON (PLAN s6).
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd


def load_dims(parquet_dir: Path) -> dict[str, list[str]]:
    return json.loads((parquet_dir / "vector_dims.json").read_text(encoding="utf-8"))


def load_vectors(parquet_dir: Path) -> pd.DataFrame:
    df = pd.read_parquet(parquet_dir / "player_vectors.parquet")
    # Sorted so the fit never depends on the order DuckDB happened to write rows in.
    return df.sort_values(["position_group", "comp_season", "player_id"]).reset_index(drop=True)


def group_matrix(df: pd.DataFrame, group: str, dims: int) -> tuple[pd.DataFrame, np.ndarray]:
    """Rows of one group and their (n, dims) matrix; a row of the wrong width is a pipeline bug."""
    rows = df[df["position_group"] == group].reset_index(drop=True)
    if rows.empty:
        return rows, np.empty((0, dims))
    z = np.vstack([np.asarray(v, dtype=float) for v in rows["z"]])
    if z.shape[1] != dims:
        raise ValueError(f"{group}: vectors have {z.shape[1]} dims but vector_dims.json lists {dims}")
    return rows, z
