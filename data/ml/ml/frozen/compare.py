"""How much weaker are the frozen models? Scores them against the shipped, full-season ones.

    python -m ml frozen --frozen ../frozen --build ../build --freeze 2016-01-01

Design position: the two versions' own test scores come from different matches, so comparing those would mix the model
with the sample. Where a model makes a prediction (xG, xGOT, VAEP) both versions are scored on the SAME matches after
the freeze, which neither was trained on, with paired match-level intervals. xT, the priors, the similarity method and
the roles predict nothing that can be scored this way, so they are described side by side and marked as such.

This runs after the frozen build is finished and nothing here goes back into it. Model-level figures only: no player
appears in the output.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.common.bootstrap import bootstrap_draws, paired_difference, summarise_ci
from ml.common.config import ML_ROOT, load_config
from ml.common.evaluate import BOOTSTRAP_METRICS, MetricFn, fast_brier, fast_log_loss
from ml.vaep.actions import EVENT_COLUMNS, events_to_actions
from ml.vaep.export import onnx_probability
from ml.vaep.features import build_features, fold_of
from ml.vaep.labels import make_labels
from ml.xg.data import split_by_match
from ml.xg.features import encode
from ml.xgot.features import encode_xgot, on_target

FROZEN, FULL = "frozen", "full_season"
VAEP_METRICS: dict[str, MetricFn] = {"log_loss": fast_log_loss, "brier": fast_brier}


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def predict_logistic(model: Mapping[str, Any], features: np.ndarray) -> np.ndarray:
    """The exported logistic regression, applied the way the pipeline applies it."""
    weights = np.array([model["coefficients"][name] for name in model["spec"]["feature_names"]])
    return 1 / (1 + np.exp(-(model["intercept"] + features @ weights)))


def score_pair(
    y: np.ndarray,
    preds: dict[str, np.ndarray],
    groups: np.ndarray,
    n_boot: int,
    seed: int,
    metrics: Mapping[str, MetricFn] | None = None,
) -> dict[str, Any]:
    """Both versions on the same rows: point, interval, and frozen minus full season on shared resamples of matches."""
    fns = dict(metrics or BOOTSTRAP_METRICS)
    draws = bootstrap_draws(y, preds, groups, n_boot, seed, fns)
    point = {name: {k: fn(y, p) for k, fn in fns.items()} for name, p in preds.items()}
    return {
        "n_rows": int(len(y)),
        "n_matches": int(len(np.unique(groups))),
        "base_rate": float(np.mean(y)),
        "mean_prediction": {name: float(np.mean(p)) for name, p in preds.items()},
        "scores": summarise_ci(draws, point),
        "frozen_minus_full": [paired_difference(draws, point, FROZEN, FULL, k) for k in fns],
    }


def unseen_shots(shots: pd.DataFrame, matches: pd.DataFrame, freeze: str) -> pd.DataFrame:
    """Shots of the full-season model's own held-out matches that were played on or after the freeze date."""
    _, _, test = split_by_match(shots, cfg=load_config("xg"))
    late = set(matches.loc[matches["match_date"].astype(str) >= freeze, "match_id"])
    return test[test["match_id"].isin(late)]


def compare_xg(shots: pd.DataFrame, exports: dict[str, Path]) -> dict[str, Any]:
    cfg = load_config("xg")["bootstrap"]
    for name, folder in exports.items():
        winner = read_json(folder / "xg" / "manifest.json")["winner"]
        if winner != "lr":
            raise ValueError(f"the {name} xG model is {winner}; this comparison only applies the logistic regression")
    rows = shots[~shots["is_penalty"]]
    models = {name: read_json(folder / "xg" / "coefficients.json") for name, folder in exports.items()}
    preds = {name: predict_logistic(m, encode(rows, m["spec"])) for name, m in models.items()}
    out = score_pair(
        rows["is_goal"].to_numpy().astype(int),
        {**preds, "statsbomb_xg": rows["xg_statsbomb"].to_numpy(dtype=float)},
        rows["match_id"].to_numpy(),
        cfg["n_boot"],
        cfg["seed"],
    )
    out["penalty_xg"] = {name: m["penalty_xg"]["value"] for name, m in models.items()}
    return out


def compare_xgot(shots: pd.DataFrame, exports: dict[str, Path]) -> dict[str, Any]:
    cfg = load_config("xgot")
    rows = on_target(shots, cfg["on_target"])
    models = {name: read_json(folder / "xgot" / "coefficients.json") for name, folder in exports.items()}
    preds = {name: predict_logistic(m, encode_xgot(rows, m["spec"])) for name, m in models.items()}
    boot = cfg["bootstrap"]
    return score_pair(
        rows["is_goal"].to_numpy().astype(int), preds, rows["match_id"].to_numpy(), boot["n_boot"], boot["seed"]
    )


def vaep_probabilities(folder: Path, target: str, x: np.ndarray, match_id: np.ndarray) -> np.ndarray:
    """Each match scored by the model of its fold: for the full-season models, the one that never saw it."""
    manifest = read_json(folder / "manifest.json")
    fold = np.asarray(fold_of(match_id, manifest["folds"]["k"]))
    p = np.zeros(len(x))
    for f, name in enumerate(manifest["models"][target]):
        rows = fold == f
        if rows.any():
            p[rows] = onnx_probability((folder / name).read_bytes(), x[rows])
    return p


def compare_vaep(events: pd.DataFrame, penalties: set[str], exports: dict[str, Path]) -> dict[str, Any]:
    cfg = load_config("vaep")
    actions = events_to_actions(events, penalties)
    x = build_features(actions).astype(np.float32)
    groups = actions["match_id"].to_numpy()
    labels = dict(zip(("scores", "concedes"), make_labels(actions, cfg["labels"]["horizon"])))
    boot = cfg["bootstrap"]
    return {
        target: score_pair(
            y,
            {name: vaep_probabilities(folder / "vaep", target, x, groups) for name, folder in exports.items()},
            groups,
            boot["n_boot"],
            boot["seed"],
            VAEP_METRICS,
        )
        for target, y in labels.items()
    }


def compare_xt(exports: dict[str, Path]) -> dict[str, Any]:
    grids = {name: read_json(folder / "xt" / "xt_grid.json") for name, folder in exports.items()}
    a, b = (np.asarray(grids[name]["values"], dtype=float).ravel() for name in (FROZEN, FULL))
    return {
        "n_moves": {name: g["n_moves"] for name, g in grids.items()},
        "n_shots": {name: g["n_shots"] for name, g in grids.items()},
        "correlation": float(np.corrcoef(a, b)[0, 1]),
        "mean_absolute_difference": float(np.abs(a - b).mean()),
        "largest_difference": float(np.abs(a - b).max()),
        "largest_value": {FROZEN: float(a.max()), FULL: float(b.max())},
    }


def describe_priors(reports: dict[str, Path]) -> dict[str, Any]:
    """Each version's own odd/even check, on the metrics both of them have."""
    found = {name: read_json(folder / "shrinkage" / "metrics.json") for name, folder in reports.items()}
    rows = {name: {r["metric_id"]: r for r in s["evaluation"]["rows"]} for name, s in found.items()}
    shared = sorted(set(rows[FROZEN]) & set(rows[FULL]))
    return {
        "metrics_in_both": len(shared),
        **{
            name: {
                "n_players": s["n_players"],
                "metrics": len(rows[name]),
                "macro_gain": s["evaluation"]["macro_gain"],
                "mean_gain_shared": float(np.mean([rows[name][m]["gain"] for m in shared])),
                "metrics_improved": s["evaluation"]["metrics_improved"],
                "coverage": s["evaluation"]["coverage_overall"],
                "level": s["evaluation"]["level"],
            }
            for name, s in found.items()
        },
    }


def describe_similarity(reports: dict[str, Path]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for name, folder in reports.items():
        s = read_json(folder / "similarity" / "metrics.json")
        decision = s["evaluation"]["decision"]
        out[name] = {
            "shipped": decision["shipped"],
            "fresh_choice": decision.get("fresh_choice", decision["shipped"]),
            "min_half_minutes": s["min_half_minutes"],
            "chance_recall5": s["evaluation"]["chance"]["recall@5"],
            "recall": [
                {
                    k: r[k]
                    for k in ("min_half_minutes", "n_players", "baseline_recall5", "shipped_recall5", "paired_recall5")
                }
                for r in s["sensitivity"]
            ],
        }
    return out


def describe_roles(reports: dict[str, Path]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for name, folder in reports.items():
        groups = read_json(folder / "roles" / "metrics.json")["groups"]
        out[name] = {
            g: {"n": b["n"], "k": b["k"], "silhouette": b["silhouette"], "stability_ari": b["subsample"]["ari"]["mean"]}
            for g, b in groups.items()
        }
    return out


def build_comparison(frozen: Path, build: Path, freeze: str) -> dict[str, Any]:
    exports = {FROZEN: frozen / "ml" / "exports", FULL: ML_ROOT / "exports"}
    reports = {FROZEN: frozen / "ml" / "reports", FULL: ML_ROOT / "reports"}
    parquet = build / "parquet"
    shots = pd.read_parquet(parquet / "shots.parquet")
    matches = pd.read_parquet(parquet / "matches.parquet", columns=["match_id", "match_date"])
    late = sorted(matches.loc[matches["match_date"].astype(str) >= freeze, "match_id"])
    events = pd.read_parquet(parquet / "events", columns=EVENT_COLUMNS, filters=[("match_id", "in", late)])
    unseen = unseen_shots(shots, matches, freeze)
    penalties = {str(e) for e in shots.loc[shots["is_penalty"], "event_id"]}
    return {
        "freeze": freeze,
        "n_matches_after": len(late),
        "scored_on_unseen_matches": {
            "xg": compare_xg(unseen, exports),
            "xgot": compare_xgot(unseen, exports),
            "vaep": compare_vaep(events, penalties, exports),
        },
        "xt": compare_xt(exports),
        "not_like_for_like": {
            "priors": describe_priors(reports),
            "similarity": describe_similarity(reports),
            "roles": describe_roles(reports),
        },
    }


def render(c: dict[str, Any]) -> str:
    """The scored part as a Markdown table; the rest is in the JSON."""
    scored = c["scored_on_unseen_matches"]
    blocks = [("xG", scored["xg"]), ("xGOT", scored["xgot"]), *((f"VAEP {t}", b) for t, b in scored["vaep"].items())]
    out = [
        "| Model | Rows | Matches | Metric | Frozen | Full season | Frozen minus full [95%] |",
        "|---|---|---|---|---|---|---|",
    ]
    for name, b in blocks:
        for d in b["frozen_minus_full"]:
            values = [b["scores"][v][d["metric"]]["estimate"] for v in (FROZEN, FULL)]
            out.append(
                f"| {name} | {b['n_rows']} | {b['n_matches']} | {d['metric']} | {values[0]:.5f} | {values[1]:.5f} "
                f"| {d['estimate']:+.5f} [{d['lo']:+.5f}, {d['hi']:+.5f}] |"
            )
    xt = c["xt"]
    out += [
        "",
        f"xT grid: correlation {xt['correlation']:.4f}, mean cell difference {xt['mean_absolute_difference']:.4f}, "
        f"largest {xt['largest_difference']:.4f}.",
    ]
    return "\n".join(out)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m ml frozen", description=__doc__)
    ap.add_argument("--frozen", required=True, help="the finished frozen folder (holds ml/exports and ml/reports)")
    ap.add_argument("--build", required=True, help="the full-season build folder (holds parquet/)")
    ap.add_argument("--freeze", required=True, help="first date the frozen models did not see, YYYY-MM-DD")
    ap.add_argument("--out", default=None, help="where to write the JSON (default <frozen>/comparison.json)")
    args = ap.parse_args(argv)
    frozen = Path(args.frozen).resolve()
    comparison = build_comparison(frozen, Path(args.build).resolve(), args.freeze)
    out = Path(args.out) if args.out else frozen / "comparison.json"
    out.write_text(json.dumps(comparison, indent=1) + "\n", encoding="utf-8")
    print(render(comparison))


if __name__ == "__main__":
    main()
