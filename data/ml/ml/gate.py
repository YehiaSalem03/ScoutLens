"""`python -m ml gate`: refit the shipped models and compare them with what is committed.

Real-data metrics cannot run in CI because the StatsBomb data is not in the repo (licence), so this
is the local check that a code change did not silently move a model. It fits the xG and xGOT models (about
10 seconds, no tuning or bootstrap), then checks that:
  - the held-out point metrics match reports/xg/metrics.json within a tolerance;
  - the exported files (coefficients, parity fixture, ONNX, manifest) are unchanged.
Exit code 0 on a match, 1 on any drift, 2 when the data is missing.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

from ml.common.config import ML_ROOT, load_config
from ml.xg import pipeline
from ml.xg.evaluate import evaluate_all
from ml.xg.features import encode
from ml.xg.train import predict_xgb
from ml.xgot import pipeline as xgot_pipeline

METRIC_TOLERANCE = 1e-4
EXPORT_FILES = ("coefficients.json", "parity.json", "model.onnx", "manifest.json")
XGOT_EXPORT_FILES = ("coefficients.json", "parity.json", "manifest.json")


def fresh_held_out(data: pipeline.XgData, trained: Any, bins: int) -> dict[str, dict[str, float]]:
    x = encode(data.test, trained.spec)
    y = data.test["is_goal"].to_numpy().astype(int)
    result = evaluate_all(
        y,
        {
            "logistic_regression": trained.lr.predict(x),
            "xgboost": predict_xgb(trained.xgb, x),
            "statsbomb_xg": data.test["xg_statsbomb"].to_numpy(dtype=float),
        },
        bins,
    )
    return {k: v["metrics"] for k, v in result["models"].items()}


def compare_metrics(committed: dict[str, Any], fresh: dict[str, dict[str, float]], tol: float) -> list[str]:
    problems = []
    for model, metrics in committed["result"]["models"].items():
        for key, was in metrics["metrics"].items():
            now = fresh[model][key]
            if abs(now - was) > tol:
                problems.append(f"{model}.{key}: committed {was:.6f}, fresh {now:.6f}")
    return problems


def compare_exports(fresh_dir: Path, committed_dir: Path) -> list[str]:
    problems = []
    for name in EXPORT_FILES:
        if (fresh_dir / name).read_bytes() != (committed_dir / name).read_bytes():
            problems.append(f"exports/xg/{name} differs from a fresh export")
    return problems


def check_xgot(shots: Path, tol: float) -> tuple[list[str], str]:
    """Refit xGOT and compare held-out point metrics and exports with the committed ones."""
    from ml.common.evaluate import full_metrics

    cfg = load_config("xgot")
    reports, exports = ML_ROOT / "reports" / "xgot", ML_ROOT / "exports" / "xgot"
    committed = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))["harness"]["held_out"]["point"]
    data = xgot_pipeline.load_data(shots, cfg)
    trained = xgot_pipeline.train(data, cfg)
    y = data.test["is_goal"].to_numpy().astype(int)
    fresh = {k: full_metrics(y, p) for k, p in xgot_pipeline.predictions(data, trained, data.test).items()}
    problems = [
        f"xgot {model}.{key}: committed {was:.6f}, fresh {fresh[model][key]:.6f}"
        for model, metrics in committed.items()
        for key, was in metrics.items()
        if abs(fresh[model][key] - was) > tol
    ]
    with tempfile.TemporaryDirectory() as tmp:
        xgot_pipeline.export(data, trained, cfg, Path(tmp), committed)
        problems += [
            f"exports/xgot/{name} differs from a fresh export"
            for name in XGOT_EXPORT_FILES
            if (Path(tmp) / name).read_bytes() != (exports / name).read_bytes()
        ]
    shipped = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))["shipped_model_id"]
    return problems, shipped


def _close(a: Any, b: Any, tol: float = 1e-4) -> bool:
    """Equal JSON values, with numbers compared to a relative tolerance: the optimiser stops at slightly different digits
    between machines. The content-hashed `model_id` is skipped for the same reason; the numbers it hashes are checked."""
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_close(a[k], b[k], tol) for k in a if k != "model_id")
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_close(x, y, tol) for x, y in zip(a, b))
    if isinstance(a, bool) or isinstance(b, bool) or not isinstance(a, int | float) or not isinstance(b, int | float):
        return bool(a == b)
    return abs(a - b) <= tol * max(1.0, abs(b))


def report_id_problems(report: dict[str, Any], priors: dict[str, Any]) -> list[str]:
    """The model card is built from the report, so a report from another fit names a model that was never shipped."""
    if report.get("model_id") == priors.get("model_id"):
        return []
    return [
        f"reports/shrinkage/metrics.json is for {report.get('model_id')}, exports/shrinkage/priors.json is "
        f"{priors.get('model_id')}; regenerate both with `ml shrinkage all`"
    ]


def check_shrinkage() -> tuple[list[str], str]:
    """Refit the shrinkage priors from the built DuckDB and compare them with the committed priors.json."""
    from ml.shrinkage import data as sdata
    from ml.shrinkage import export
    from ml.shrinkage import pipeline as spipe

    cfg = load_config("shrinkage")
    db = (ML_ROOT / cfg["data"]["duckdb"]).resolve()
    if not db.exists():
        return [f"shrinkage: {db} is missing, run `pnpm data:build --scope=pl1516`"], "none"
    matches, counts = sdata.load_duckdb(db, cfg["data"]["comp_season"])
    fitted = spipe.fit_priors(matches, counts, spipe.build_specs(counts, cfg), cfg)
    priors = export.build_priors(fitted, cfg)
    with tempfile.TemporaryDirectory() as tmp:
        export.write_exports(priors, Path(tmp))
        problems = [
            f"exports/shrinkage/{name} differs from a fresh export"
            for name in ("priors.json", "parity.json")
            if not _close(
                json.loads((Path(tmp) / name).read_text(encoding="utf-8")),
                json.loads((ML_ROOT / "exports" / "shrinkage" / name).read_text(encoding="utf-8")),
            )
        ]
    committed = {
        name: json.loads((ML_ROOT / folder / "shrinkage" / name).read_text(encoding="utf-8"))
        for folder, name in (("reports", "metrics.json"), ("exports", "priors.json"))
    }
    problems += report_id_problems(committed["metrics.json"], committed["priors.json"])
    # The shipped id, not the fresh fit's: the hash covers the last digits, which differ between two builds.
    return problems, str(committed["priors.json"]["model_id"])


def check_vaep() -> tuple[list[str], str]:
    """VAEP is too slow to refit here (minutes), so check the committed export holds together: the model id is the
    hash of the ONNX files, and the parity fixture's probabilities are reproduced by the files on disk."""
    import hashlib

    import numpy as np

    from ml.common.onnx_run import onnx_probability

    exports = ML_ROOT / "exports" / "vaep"
    manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
    problems: list[str] = []
    digest = hashlib.sha256()
    blobs: dict[str, list[bytes]] = {}
    for target in ("scores", "concedes"):
        blobs[target] = [(exports / name).read_bytes() for name in manifest["models"][target]]
        for blob in blobs[target]:
            digest.update(blob)
    if f"vaep-xgb-{digest.hexdigest()[:8]}" != manifest["model_id"]:
        problems.append("exports/vaep: model_id does not match the ONNX files")
    parity = json.loads((exports / "parity.json").read_text(encoding="utf-8"))
    x = np.asarray(parity["features"], dtype=float)
    folds = np.asarray(parity["folds"])
    for target, key in (("scores", "p_score"), ("concedes", "p_concede")):
        fresh = np.zeros(len(x))
        for f in set(folds.tolist()):
            fresh[folds == f] = onnx_probability(blobs[target][f], x[folds == f])
        if np.abs(fresh - np.asarray(parity[key])).max() > 1e-6:
            problems.append(f"exports/vaep: parity.json {key} is not reproduced by the ONNX files")
    return problems, str(manifest["model_id"])


def check_nn() -> tuple[list[str], str]:
    """The network is a benchmark: check the committed manifest agrees with the committed report's decision, and that
    ONNX files exist, with a matching content hash, only when the network won. Refitting takes about half an hour, so no refit here."""
    exports, reports = ML_ROOT / "exports" / "nn", ML_ROOT / "reports" / "nn"
    manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
    decision = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))["decision"]
    problems: list[str] = []
    if manifest["shipped"] != decision["ship_network"]:
        problems.append("exports/nn: manifest.shipped disagrees with reports/nn/metrics.json")
    files = sorted(exports.glob("fold*.onnx"))
    if manifest["shipped"]:
        digest = hashlib.sha256()
        for name in manifest["models"]:
            digest.update((exports / name).read_bytes())
        if f"nn-transformer-{digest.hexdigest()[:8]}" != manifest["model_id"]:
            problems.append("exports/nn: model_id does not match the ONNX files")
    elif files:
        problems.append("exports/nn: ONNX files present although the network is not shipped")
    return problems, str(manifest["model_id"])


def check_similarity() -> tuple[list[str], str]:
    """Refit the noise whitening from the built data and compare it with the committed export, and check the committed
    manifest agrees with the committed report's decision. The refit is cheap (a few seconds)."""
    import numpy as np

    from ml.similarity import cli as scli
    from ml.similarity import export

    exports, reports = ML_ROOT / "exports" / "similarity", ML_ROOT / "reports" / "similarity"
    manifest = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))
    decision = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))["evaluation"]["decision"]
    problems: list[str] = []
    if manifest["shipped"] != decision["shipped"]:
        problems.append("exports/similarity: manifest.shipped disagrees with reports/similarity/metrics.json")
    if manifest["shipped"] != "noise_whitened_cosine":
        return problems, str(manifest["similarity_id"])
    cfg = load_config("similarity")
    committed = json.loads((exports / "whitening.json").read_text(encoding="utf-8"))
    if committed["similarity_id"] != export.similarity_id(committed["groups"]):
        problems.append("exports/similarity: similarity_id does not match the matrices")
    try:
        groups = scli.load_groups(cfg, cfg["evaluate"]["min_half_minutes"])
    except FileNotFoundError:
        return problems + ["similarity: the built vectors are missing, run `pnpm data:build --scope=pl1516`"], str(
            manifest["similarity_id"]
        )
    fresh, _ = export.build_whitening(groups, 1, cfg["evaluate"]["seed"])
    for group, body in fresh.items():
        old = np.asarray(committed["groups"][group]["w"])
        if np.abs(np.asarray(body["w"]) - old).max() > 1e-6:
            problems.append(f"exports/similarity: the {group} whitening differs from a fresh fit")
    return problems, str(manifest["similarity_id"])


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml gate", description=__doc__)
    ap.add_argument("--tolerance", type=float, default=METRIC_TOLERANCE)
    ap.add_argument("--shots", default=None)
    args = ap.parse_args(argv)

    cfg = load_config("xg")
    shots = Path(args.shots) if args.shots else (ML_ROOT / cfg["data"]["shots"]).resolve()
    if not shots.exists():
        print(f"ml:gate needs the built shots table at {shots}. Run `pnpm data:build --scope=pl1516` first.")
        sys.exit(2)
    reports, exports = ML_ROOT / "reports" / "xg", ML_ROOT / "exports" / "xg"
    committed = json.loads((reports / "metrics.json").read_text(encoding="utf-8"))

    data = pipeline.load_data(shots, cfg)
    trained = pipeline.train(data, cfg, use_cache=False)
    fresh = fresh_held_out(data, trained, cfg["calibration"]["bins"])
    problems = compare_metrics(committed, fresh, args.tolerance)
    with tempfile.TemporaryDirectory() as tmp:
        held = {k: committed["result"]["models"][k]["metrics"] for k in committed["result"]["models"]}
        pipeline.export(data, trained, cfg, Path(tmp), held)
        problems += compare_exports(Path(tmp), exports)

    xgot_problems, xgot_shipped = check_xgot(shots, args.tolerance)
    problems += xgot_problems
    shrink_problems, shrink_shipped = check_shrinkage()
    problems += shrink_problems
    vaep_problems, vaep_shipped = check_vaep()
    problems += vaep_problems
    nn_problems, nn_shipped = check_nn()
    problems += nn_problems
    sim_problems, sim_shipped = check_similarity()
    problems += sim_problems
    if problems:
        print("ml:gate FAILED, the committed models and reports are out of step with the code:")
        print("\n".join(f"  - {p}" for p in problems))
        sys.exit(1)
    shipped = json.loads((exports / "manifest.json").read_text(encoding="utf-8"))["shipped_model_id"]
    print(
        f"ml:gate ok: held-out metrics within {args.tolerance} and exports unchanged (shipped {shipped}, {xgot_shipped}, {shrink_shipped}, {vaep_shipped}, {nn_shipped}, {sim_shipped})."
    )
