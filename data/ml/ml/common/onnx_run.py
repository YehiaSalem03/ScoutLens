"""Run an exported binary classifier with onnxruntime."""

from __future__ import annotations

import numpy as np

# The input name the exports are written with.
ONNX_INPUT_NAME = "input"


def onnx_probability(onnx_bytes: bytes, x: np.ndarray) -> np.ndarray:
    """P(positive class) per row."""
    import onnxruntime as ort

    sess = ort.InferenceSession(onnx_bytes, providers=["CPUExecutionProvider"])
    probs = sess.run(None, {ONNX_INPUT_NAME: x.astype(np.float32)})[1]
    # The output is a list of {class: prob} dicts or an (N, 2) array, depending on the converter.
    if isinstance(probs, list):
        return np.array([row[1] for row in probs], dtype=float)
    return np.asarray(probs)[:, 1].astype(float)
