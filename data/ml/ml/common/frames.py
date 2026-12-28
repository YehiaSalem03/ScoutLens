"""Data frames as the JSON the exports are written in."""

from __future__ import annotations

import json
from typing import Any

import pandas as pd


def json_records(df: pd.DataFrame) -> list[dict[str, Any]]:
    """One dict per row, with missing values as null rather than NaN."""
    return json.loads(df.astype(object).where(df.notna(), None).to_json(orient="records"))
