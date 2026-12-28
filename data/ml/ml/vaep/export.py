"""Export VAEP for the pipeline: ten ONNX models (two targets by five folds), a manifest, and a parity fixture.

Design position: the pipeline never needs Python. It loads these files, builds the features with its own port, picks
the fold model of each match by the same hash rule and writes a value for every action. The parity fixture is made
of SYNTHETIC events (no StatsBomb rows) with the Python actions, features, probabilities and values, so the Node
tests prove the whole path to 1e-5. The model id is a content hash: retraining changes `data_version`.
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

from .actions import ACTION_GROUPS, ACTION_TYPES, EVENT_COLUMNS, events_to_actions
from .features import FEATURE_NAMES, FOLD_MULTIPLIER, build_features, fold_of
from .labels import action_values
from .pipeline import TARGETS, CrossFit, VaepData
from .synthetic import make_events

ONNX_INPUT_NAME = "input"
ONNX_OPSET = 15
PARITY_TOLERANCE = 1e-5
PARITY_SEED = 20260103
PARITY_PER_MATCH = 90


def to_onnx(model: Any, graph_name: str) -> bytes:
    onnx_model = convert_xgboost(
        model, initial_types=[(ONNX_INPUT_NAME, FloatTensorType([None, len(FEATURE_NAMES)]))], target_opset=ONNX_OPSET
    )
    onnx_model.graph.name = graph_name  # the converter's random uuid would change the content hash on every export
    return onnx_model.SerializeToString()


def onnx_probability(onnx_bytes: bytes, x: np.ndarray) -> np.ndarray:
    import onnxruntime as ort

    sess = ort.InferenceSession(onnx_bytes, providers=["CPUExecutionProvider"])
    probs = sess.run(None, {ONNX_INPUT_NAME: x.astype(np.float32)})[1]
    if isinstance(probs, list):
        return np.array([row[1] for row in probs], dtype=float)
    return np.asarray(probs)[:, 1].astype(float)


def _json_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    out = df.astype(object).where(df.notna(), None)
    return json.loads(out.to_json(orient="records"))


def parity_matches(k: int) -> int:
    """First match id such that it and the next one fall in different folds, so the fixture exercises fold choice."""
    m = 1000
    while int(fold_of(m, k)) == int(fold_of(m + 1, k)):
        m += 1
    return m


def parity_payload(onnx: dict[str, list[bytes]], priors: dict[str, float], cfg: dict[str, Any]) -> dict[str, Any]:
    k = cfg["folds"]["k"]
    events, penalties = make_events(2, PARITY_PER_MATCH, seed=PARITY_SEED, first_match_id=parity_matches(k))
    actions = events_to_actions(events, penalties)
    x = build_features(actions)
    fold = np.asarray(fold_of(actions["match_id"].to_numpy(), k))
    p = {t: np.zeros(len(actions)) for t in TARGETS}
    for f in range(k):
        rows = fold == f
        if rows.any():
            for t in TARGETS:
                p[t][rows] = onnx_probability(onnx[t][f], x[rows])
    values = action_values(actions, p["scores"], p["concedes"], priors, cfg["labels"]["same_phase_seconds"])
    ev = events.copy()
    ev["is_penalty"] = ev["event_id"].isin(penalties)
    return {
        "note": "Synthetic events (no StatsBomb data) with the Python reference actions, features, probabilities and values.",
        "tolerance": PARITY_TOLERANCE,
        "events": _json_rows(ev),
        "actions": _json_rows(actions),
        "features": [[round(float(v), 10) for v in row] for row in x],
        "folds": fold.tolist(),
        "p_score": p["scores"].tolist(),
        "p_concede": p["concedes"].tolist(),
        "values": {c: values[c].tolist() for c in ("offensive", "defensive", "vaep")},
    }


def write_exports(
    out_dir: str | Path, data: VaepData, fit: CrossFit, cfg: dict[str, Any], oof_summary: dict[str, Any]
) -> dict[str, Any]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    onnx: dict[str, list[bytes]] = {t: [] for t in TARGETS}
    files: dict[str, list[str]] = {t: [] for t in TARGETS}
    digest = hashlib.sha256()
    for t in TARGETS:
        for f, model in enumerate(fit.xgb[t]):
            blob = to_onnx(model, f"scoutlens_vaep_{t}_fold{f}")
            name = f"{t}_fold{f}.onnx"
            (out / name).write_bytes(blob)
            onnx[t].append(blob)
            files[t].append(name)
            digest.update(blob)
    model_id = f"vaep-xgb-{digest.hexdigest()[:8]}"
    (out / "parity.json").write_text(json.dumps(parity_payload(onnx, data.priors, cfg)) + "\n", encoding="utf-8")
    manifest = {
        "model_id": model_id,
        "scope": cfg["data"]["scope"],
        "horizon": cfg["labels"]["horizon"],
        "same_phase_seconds": cfg["labels"]["same_phase_seconds"],
        "folds": {
            "k": cfg["folds"]["k"],
            "rule": f"fold = (((match_id * {FOLD_MULTIPLIER}) mod 2^32) >> 16) mod k; the model of fold f never saw matches of fold f",
        },
        "onnx_input": ONNX_INPUT_NAME,
        "models": files,
        "priors": data.priors,
        "action_types": ACTION_TYPES,
        "action_groups": ACTION_GROUPS,
        "feature_names": FEATURE_NAMES,
        "event_columns": EVENT_COLUMNS,
        "n_actions": int(len(data.actions)),
        "out_of_fold": oof_summary,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest
