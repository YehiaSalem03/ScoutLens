"""Load a model's YAML config from data/ml/configs/."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

ML_ROOT = Path(__file__).resolve().parents[2]
CONFIG_DIR = ML_ROOT / "configs"


def load_config(model: str, path: str | Path | None = None) -> dict[str, Any]:
    """The parsed `configs/<model>.yaml`, or the file at `path` when one is given."""
    target = Path(path) if path else CONFIG_DIR / f"{model}.yaml"
    with target.open(encoding="utf-8") as fh:
        cfg = yaml.safe_load(fh)
    if not isinstance(cfg, dict):
        raise ValueError(f"{target} must hold a mapping at the top level")
    return cfg
