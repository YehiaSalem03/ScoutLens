"""ONNX export of the network and the manifest that records the ship decision.

Design position: the ONNX graph takes the same flat VAEP feature vector as the boosted models and has the
standardiser and the token gather inside it, so a serving path only swaps the model file and reads two
probabilities. The files are written only when the network wins the benchmark; otherwise the manifest says so and
the boosted model stays in the product. The export itself is exercised on synthetic data by the tests.
"""

from __future__ import annotations

import hashlib
import io
import json
from pathlib import Path
from typing import Any

import numpy as np
import torch

from ml.vaep.features import FEATURE_NAMES, FOLD_MULTIPLIER

from .model import FlatExport
from .train import FittedNet

ONNX_INPUT_NAME = "input"
ONNX_OPSET = 17


def to_onnx(fitted: FittedNet) -> bytes:
    wrapper = FlatExport(fitted.net, fitted.scaler, len(FEATURE_NAMES)).eval()
    sample = torch.zeros(2, len(FEATURE_NAMES))
    buffer = io.BytesIO()
    torch.onnx.export(
        wrapper,
        (sample,),
        buffer,  # type: ignore[arg-type, unused-ignore]  # needed only when torch is installed
        input_names=[ONNX_INPUT_NAME],
        output_names=["probabilities"],
        dynamic_axes={ONNX_INPUT_NAME: {0: "n"}, "probabilities": {0: "n"}},
        opset_version=ONNX_OPSET,
        dynamo=False,
    )
    return buffer.getvalue()


def onnx_probability(onnx_bytes: bytes, x: np.ndarray) -> np.ndarray:
    """(n, 2): P(score), P(concede)."""
    import onnxruntime as ort

    sess = ort.InferenceSession(onnx_bytes, providers=["CPUExecutionProvider"])
    return np.asarray(sess.run(None, {ONNX_INPUT_NAME: x.astype(np.float32)})[0], dtype=float)


def write_exports(
    out_dir: str | Path, nets: list[FittedNet], cfg: dict[str, Any], decision: dict[str, Any], summary: dict[str, Any]
) -> dict[str, Any]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob("fold*.onnx"):
        stale.unlink()
    files: list[str] = []
    model_id = "nn-transformer-not-shipped"
    if decision["ship_network"]:
        digest = hashlib.sha256()
        for f, fitted in enumerate(nets):
            blob = to_onnx(fitted)
            (out / f"fold{f}.onnx").write_bytes(blob)
            files.append(f"fold{f}.onnx")
            digest.update(blob)
        model_id = f"nn-transformer-{digest.hexdigest()[:8]}"
    manifest = {
        "model_id": model_id,
        "shipped": bool(decision["ship_network"]),
        "decision": decision["verdict"],
        "rule": cfg["decision"]["rule"],
        "scope": cfg["data"]["scope"],
        "architecture": {**cfg["net"], "parameters": summary["cost"]["neural_parameters"]},
        "folds": {
            "k": cfg["folds"]["k"],
            "rule": f"same as VAEP: fold = (((match_id * {FOLD_MULTIPLIER}) mod 2^32) >> 16) mod k",
        },
        "onnx_input": ONNX_INPUT_NAME,
        "onnx_output": "probabilities (n, 2): P(score), P(concede)",
        "models": files,
        "feature_names": FEATURE_NAMES,
        "paired_log_loss": {
            t: {"estimate": d["estimate"], "lo": d["lo"], "hi": d["hi"]} for t, d in decision["differences"].items()
        },
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest
