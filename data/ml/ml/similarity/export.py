"""Export the shipped similarity variant: a per-group whitening matrix the pipeline applies to every player vector.

Only `noise_whitened_cosine` needs an export (the baseline is computed by the API from the z vectors). The matrix is
the inverse square root of the noise covariance (Ledoit-Wolf over a player's own half-to-half differences, halved),
fitted on every eligible player of the group. `parity.json` holds SYNTHETIC vectors and their products with the
matrix, so the TypeScript port is checked without committing a single player row.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np

from .data import GroupHalves
from .scorers import Training, noise_root

DECIMALS = 9
SERVABLE = ("weighted_cosine", "noise_whitened_cosine")


def similarity_id(groups: dict[str, Any]) -> str:
    body = json.dumps(groups, sort_keys=True, separators=(",", ":")).encode()
    return f"sim-nwc-{hashlib.sha256(body).hexdigest()[:8]}"


def build_whitening(groups: list[GroupHalves], parity_rows: int, seed: int) -> tuple[dict[str, Any], dict[str, Any]]:
    out: dict[str, Any] = {}
    parity: dict[str, Any] = {}
    rng = np.random.default_rng(seed)
    for g in groups:
        diff = g.z_half[:, 0, :] - g.z_half[:, 1, :]
        w = np.round(noise_root(Training(z_full=g.z_full, half_diff=diff, key_mask=g.key_mask)), DECIMALS)
        out[g.group] = {"dims": g.dims, "n_players": int(len(g.player_ids)), "w": w.tolist()}
        z = np.round(rng.normal(0.0, 1.0, size=(parity_rows, len(g.dims))), 6)
        parity[g.group] = {"z": z.tolist(), "zw": np.round(z @ w.T, 12).tolist()}
    return out, parity


def write_exports(
    groups: list[GroupHalves], cfg: dict[str, Any], decision: dict[str, Any], exports: Path
) -> dict[str, Any]:
    exports.mkdir(parents=True, exist_ok=True)
    shipped = decision["shipped"]
    if shipped not in SERVABLE:
        raise ValueError(f"{shipped} has no serving path; add one before shipping it")
    manifest: dict[str, Any] = {"shipped": shipped, "scope": cfg["data"]["scope"], "reason": decision["reason"]}
    for stale in ("whitening.json", "parity.json"):
        (exports / stale).unlink(missing_ok=True)
    if shipped == "noise_whitened_cosine":
        whitening, parity = build_whitening(groups, cfg["export"]["parity_rows"], cfg["evaluate"]["seed"])
        manifest["similarity_id"] = similarity_id(whitening)
        manifest["min_half_minutes"] = cfg["evaluate"]["min_half_minutes"]
        payload = {
            "similarity_id": manifest["similarity_id"],
            "scope": cfg["data"]["scope"],
            "kind": shipped,
            "groups": whitening,
        }
        (exports / "whitening.json").write_text(json.dumps(payload, indent=1) + "\n", encoding="utf-8")
        (exports / "parity.json").write_text(json.dumps(parity) + "\n", encoding="utf-8")
    else:
        manifest["similarity_id"] = "none"
    (exports / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest
