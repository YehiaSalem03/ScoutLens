"""priors.json (what the pipeline applies) and parity.json (what proves the TypeScript port agrees)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np

from . import core

SIG = 8


def _round(value: Any) -> Any:
    if isinstance(value, float):
        return float(f"{value:.{SIG}g}")
    if isinstance(value, dict):
        return {k: _round(v) for k, v in value.items()}
    return value


def model_id(priors: dict[str, Any]) -> str:
    text = json.dumps(priors, sort_keys=True, separators=(",", ":"))
    return f"shrink-eb-{hashlib.sha256(text.encode()).hexdigest()[:8]}"


def build_priors(fitted: dict[str, dict[str, Any]], cfg: dict[str, Any]) -> dict[str, Any]:
    metrics = _round(fitted)
    return {
        "model_id": model_id(metrics),
        "scope": cfg["data"]["scope"],
        "level": cfg["level"],
        "min_minutes": cfg["fit"]["min_minutes"],
        "metrics": metrics,
    }


def parity_cases() -> list[dict[str, Any]]:
    """Fixed inputs with scipy's answers; the TypeScript test recomputes them and compares to 1e-6."""
    cases: list[dict[str, Any]] = []
    for alpha, beta, phi, y, e in [
        (2.0, 5.0, 1.0, 0.0, 0.5),
        (0.4, 12.0, 1.3, 3.0, 4.0),
        (9.5, 0.8, 2.2, 61.0, 28.0),
        (1.2, 3.0, 1.0, 0.0, 33.0),
        (30.0, 0.5, 4.0, 700.0, 30.0),
    ]:
        p = core.gamma_posterior(alpha, beta, phi, np.array([y]), np.array([e]))
        cases.append(
            {
                "family": "gamma",
                "prior": {"alpha": alpha, "beta": beta, "phi": phi},
                "data": {"y": y, "e": e},
                "mean": float(p.mean[0]),
                "lo": float(p.lo[0]),
                "hi": float(p.hi[0]),
                "sd": float(p.sd[0]),
            }
        )
    for a, b, deff, k, n in [
        (8.0, 3.0, 1.0, 0.0, 2.0),
        (40.0, 12.0, 1.4, 55.0, 70.0),
        (2.5, 40.0, 1.0, 1.0, 9.0),
        (150.0, 40.0, 2.1, 900.0, 1100.0),
    ]:
        p = core.beta_posterior(a, b, deff, np.array([k]), np.array([n]))
        cases.append(
            {
                "family": "beta",
                "prior": {"a": a, "b": b, "deff": deff},
                "data": {"k": k, "n": n},
                "mean": float(p.mean[0]),
                "lo": float(p.lo[0]),
                "hi": float(p.hi[0]),
                "sd": float(p.sd[0]),
            }
        )
    for mu, tau2, r, s2 in [(0.0, 0.04, 0.9, 0.25), (-0.1, 0.5, -1.2, 0.01), (2.0, 1.0, 2.5, 4.0)]:
        p = core.normal_posterior(mu, tau2, np.array([r]), np.array([s2]))
        cases.append(
            {
                "family": "normal",
                "prior": {"mu": mu, "tau2": tau2},
                "data": {"r": r, "s2": s2},
                "mean": float(p.mean[0]),
                "lo": float(p.lo[0]),
                "hi": float(p.hi[0]),
                "sd": float(p.sd[0]),
            }
        )
    return cases


def write_exports(priors: dict[str, Any], out_dir: Path) -> str:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "priors.json").write_text(json.dumps(priors, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    parity = {"level": core.LEVEL, "cases": parity_cases()}
    (out_dir / "parity.json").write_text(json.dumps(parity, indent=1) + "\n", encoding="utf-8")
    return str(priors["model_id"])
