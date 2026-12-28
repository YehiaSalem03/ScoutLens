"""Load a model's YAML config from data/ml/configs/.

Design position: the configs name the default build (`../build/...`). Another build (a frozen one, say) is read by
rebasing those paths at load time, never by editing the YAML. A run on another build must not touch the committed
models, so it refuses any data path or output folder that would fall back to them.
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any

import yaml

ML_ROOT = Path(__file__).resolve().parents[2]
CONFIG_DIR = ML_ROOT / "configs"
DEFAULT_BUILD = ML_ROOT.parent / "build"
BUILD_PREFIX = "../build/"


def load_config(
    model: str,
    path: str | Path | None = None,
    build: str | Path | None = None,
    overrides: list[str] | None = None,
) -> dict[str, Any]:
    """The parsed `configs/<model>.yaml`, or the file at `path` when one is given.

    `build` moves every `data.*` path under `../build/` into that folder. `overrides` are `key.path=value`
    settings, applied after that.
    """
    target = Path(path) if path else CONFIG_DIR / f"{model}.yaml"
    with target.open(encoding="utf-8") as fh:
        cfg = yaml.safe_load(fh)
    if not isinstance(cfg, dict):
        raise ValueError(f"{target} must hold a mapping at the top level")
    if build is not None:
        _rebase(cfg, Path(build).resolve())
    for item in overrides or []:
        _override(cfg, item)
    if build is not None:
        _check_data_paths(cfg)
    return cfg


def add_data_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("--build", default=None, help="folder holding parquet/ and scoutlens.duckdb (default: data/build)")
    ap.add_argument(
        "--set",
        dest="overrides",
        action="append",
        default=None,
        metavar="KEY.PATH=VALUE",
        help="override one config value, read as YAML (repeatable)",
    )


def config_from_args(model: str, args: argparse.Namespace) -> dict[str, Any]:
    """The config of a CLI run. With `--build`, the output folders are checked before anything is read."""
    build = getattr(args, "build", None)
    if build is not None:
        for flag in ("reports", "exports"):
            folder = getattr(args, flag)
            if Path(folder).resolve().is_relative_to(ML_ROOT):
                raise ValueError(
                    f"--{flag} {folder} is inside {ML_ROOT}, where the committed models live, but --build reads "
                    f"another build. Pass --{flag} with a folder outside data/ml."
                )
    return load_config(model, args.config, build, getattr(args, "overrides", None))


def _rebase(cfg: dict[str, Any], build: Path) -> None:
    data = cfg.get("data", {})
    for key, value in data.items():
        if isinstance(value, str) and value.startswith(BUILD_PREFIX):
            data[key] = str(build / value.removeprefix(BUILD_PREFIX))


def _override(cfg: dict[str, Any], item: str) -> None:
    key, sep, value = item.partition("=")
    if not sep:
        raise ValueError(f"--set {item!r} has no '='. Write it as key.path=value.")
    node: Any = cfg
    *parents, leaf = key.split(".")
    for part in parents:
        node = node.get(part) if isinstance(node, dict) else None
    if not isinstance(node, dict) or leaf not in node:
        raise ValueError(f"--set names an unknown config key {key!r}. Check the spelling against the model's YAML.")
    node[leaf] = yaml.safe_load(value)


def _check_data_paths(cfg: dict[str, Any]) -> None:
    for key, value in cfg.get("data", {}).items():
        if not isinstance(value, str) or not ("/" in value or "\\" in value):
            continue
        path = Path(value)
        resolved = path.resolve()
        if path.is_absolute() and not resolved.is_relative_to(ML_ROOT) and not resolved.is_relative_to(DEFAULT_BUILD):
            continue
        raise ValueError(
            f"data.{key} is {value!r}, which reads the committed or default files although --build names another "
            f"build. Pass --set data.{key}=<full path outside data/ml and data/build>."
        )
