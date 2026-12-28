"""Export the fitted models for the pipeline: coefficients JSON, ONNX, and a parity fixture.

Design position: only the pipeline ever runs these artefacts (xG is precomputed into DuckDB,
so the API image never loads a model). The parity fixture is 500 SYNTHETIC shots plus the
Python predictions for each, so the Node tests prove the export without any StatsBomb row
being committed. A model id is a content hash, so a retrain changes `meta.xg_model_id` and
with it `data_version`, invalidating every cache by itself.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from onnxmltools import convert_xgboost
from onnxmltools.convert.common.data_types import FloatTensorType

from .features import GROUP_LABELS, encode
from .synthetic import make_shots
from .train import LrModel, TrainedXg, predict_xgb

PARITY_SHOTS = 500
PARITY_SEED = 20260101
ONNX_INPUT_NAME = "input"
ONNX_GRAPH_NAME = "scoutlens_xg_xgboost"
ONNX_OPSET = 15
# Max allowed |python - node| for the export (plan D8).
PARITY_TOLERANCE = 1e-5


def _hash(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()[:8]


def lr_model_id(lr: LrModel, spec: dict[str, Any]) -> str:
    body = json.dumps({"i": lr.intercept, "w": lr.coefficients.tolist(), "s": spec}, sort_keys=True).encode()
    return f"xg-lr-{_hash(body)}"


def coefficients_payload(trained: TrainedXg, penalty_rate: float, n_penalties: int, scope: str) -> dict[str, Any]:
    lr = trained.lr
    return {
        "model_id": lr_model_id(lr, trained.spec),
        "kind": "logistic_regression",
        "spec": trained.spec,
        "intercept": lr.intercept,
        "coefficients": dict(zip(trained.spec["feature_names"], lr.coefficients.tolist())),
        "regularisation_c": lr.c,
        **({"explain": explain_payload(trained)} if trained.means is not None else {}),
        "penalty_xg": {
            "value": penalty_rate,
            "provenance": f"empirical penalty conversion in the {scope} training split ({n_penalties} penalties); penalties are excluded from fitting",
        },
    }


def explain_payload(trained: TrainedXg) -> dict[str, Any]:
    """What the pipeline needs to turn a shot into per-feature log-odds contributions.

    contribution_j = coefficient_j * (x_j - mean_j), so the contributions sum exactly to
    logit(xG) - base_logit, where base_logit is the log-odds of the average training shot. Not part of
    the model id: it explains the model, it does not change a prediction.
    """
    names = trained.spec["feature_names"]
    means = trained.means
    assert means is not None
    base = float(trained.lr.intercept + trained.lr.coefficients @ means)
    return {
        "base_logit": base,
        "means": dict(zip(names, (float(m) for m in means))),
        "labels": {g: GROUP_LABELS[g] for g in sorted({n.split("=")[0] for n in names})},
    }


def convert_to_onnx(trained: TrainedXg) -> bytes:
    n = len(trained.spec["feature_names"])
    onnx_model = convert_xgboost(
        trained.xgb,
        initial_types=[(ONNX_INPUT_NAME, FloatTensorType([None, n]))],
        target_opset=ONNX_OPSET,
    )
    # The converter names the graph with a fresh random uuid on every call, which made the export
    # (and its content hash) differ between identical fits. A fixed name makes it reproducible.
    onnx_model.graph.name = ONNX_GRAPH_NAME
    return onnx_model.SerializeToString()


def _json_ready(df: pd.DataFrame) -> list[dict[str, Any]]:
    out = df.astype(object).where(df.notna(), None)
    return json.loads(out.to_json(orient="records"))


def parity_payload(trained: TrainedXg) -> dict[str, Any]:
    shots = make_shots(PARITY_SHOTS, seed=PARITY_SEED)
    x = encode(shots, trained.spec)
    return {
        "note": "Synthetic shots (no StatsBomb data) with Python reference predictions.",
        "tolerance": PARITY_TOLERANCE,
        "shots": _json_ready(
            shots[
                [
                    "x",
                    "y",
                    "body_part",
                    "shot_type",
                    "assist_type",
                    "first_time",
                    "under_pressure",
                    "defenders_in_cone",
                    "gk_distance",
                    "gk_off_line",
                    "one_on_one",
                    "follows_dribble",
                    "deflected",
                ]
            ]
        ),
        "lr": trained.lr.predict(x).tolist(),
        "xgb": predict_xgb(trained.xgb, x).astype(float).tolist(),
    }


def write_exports(
    out_dir: str | Path,
    trained: TrainedXg,
    winner: str,
    penalty_rate: float,
    n_penalties: int,
    scope: str,
    held_out: dict[str, Any],
) -> dict[str, Any]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    coeffs = coefficients_payload(trained, penalty_rate, n_penalties, scope)
    onnx_bytes = convert_to_onnx(trained)
    xgb_id = f"xg-xgb-{_hash(onnx_bytes)}"
    (out / "coefficients.json").write_text(json.dumps(coeffs, indent=2) + "\n", encoding="utf-8")
    (out / "model.onnx").write_bytes(onnx_bytes)
    (out / "parity.json").write_text(json.dumps(parity_payload(trained)) + "\n", encoding="utf-8")
    manifest = {
        "winner": winner,
        "models": {"lr": coeffs["model_id"], "xgb": xgb_id},
        "shipped_model_id": coeffs["model_id"] if winner == "lr" else xgb_id,
        "onnx_input": ONNX_INPUT_NAME,
        "scope": scope,
        "held_out": held_out,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def onnx_predict(onnx_bytes: bytes, x: np.ndarray) -> np.ndarray:
    import onnxruntime as ort

    sess = ort.InferenceSession(onnx_bytes, providers=["CPUExecutionProvider"])
    probs = sess.run(None, {ONNX_INPUT_NAME: x.astype(np.float32)})[1]
    # skl2onnx-style output is a list of {class: prob} dicts or an (N, 2) array depending on the converter.
    if isinstance(probs, list):
        return np.array([row[1] for row in probs], dtype=float)
    return np.asarray(probs)[:, 1].astype(float)
