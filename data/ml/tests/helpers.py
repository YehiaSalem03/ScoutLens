"""Helpers shared by the tests."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any


def copy_cfg_for_tests(cfg: Mapping[str, Any], **overrides: Any) -> dict[str, Any]:
    """A shallow-merged copy of a config, to shrink it."""
    merged = {k: dict(v) if isinstance(v, dict) else v for k, v in cfg.items()}
    for key, value in overrides.items():
        merged[key] = {**merged.get(key, {}), **value}
    return merged
