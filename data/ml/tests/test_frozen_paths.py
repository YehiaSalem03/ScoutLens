"""Reading another build (`--build`, `--set`) and the flags that pin a model's choices. Synthetic data only."""

import hashlib
import json
import sys
from pathlib import Path

import duckdb
import numpy as np
import pandas as pd
import pytest
import yaml
from test_similarity import _group

from ml.common.config import CONFIG_DIR, DEFAULT_BUILD, ML_ROOT, load_config
from ml.roles import run as roles_run
from ml.shrinkage import cli as shrinkage_cli
from ml.similarity import cli as similarity_cli
from ml.similarity import export
from ml.vaep import cli as vaep_cli
from ml.xg import cli as xg_cli
from ml.xg.synthetic import make_shots
from ml.xgot import cli as xgot_cli

CLIS = {"xg": xg_cli, "xgot": xgot_cli, "vaep": vaep_cli, "shrinkage": shrinkage_cli, "similarity": similarity_cli}
MODELS = sorted(p.stem for p in CONFIG_DIR.glob("*.yaml"))


def committed_files() -> dict[str, str]:
    return {
        str(p.relative_to(ML_ROOT)): hashlib.sha256(p.read_bytes()).hexdigest()
        for folder in ("exports", "reports")
        for p in sorted((ML_ROOT / folder).rglob("*"))
        if p.is_file()
    }


def out_args(tmp_path: Path) -> list[str]:
    return ["--reports", str(tmp_path / "reports"), "--exports", str(tmp_path / "exports")]


@pytest.mark.parametrize("model", MODELS)
def test_build_rebases_every_build_path(model, tmp_path):
    plain = load_config(model).get("data", {})
    xt = tmp_path / "xt_grid.json"
    overrides = [f"data.xt_grid={xt}"] if "xt_grid" in plain else []
    data = load_config(model, build=tmp_path, overrides=overrides).get("data", {})
    for key, value in plain.items():
        if key == "xt_grid":
            assert data[key] == str(xt)
        elif str(value).startswith("../build/"):
            assert Path(data[key]) == tmp_path.resolve() / value.removeprefix("../build/")
        else:
            assert data[key] == value


@pytest.mark.parametrize(
    "value", ["exports/xt/xt_grid.json", str(ML_ROOT / "exports" / "xt_grid.json"), str(DEFAULT_BUILD / "xt.json")]
)
def test_build_refuses_a_data_path_left_on_the_committed_files(value, tmp_path):
    with pytest.raises(ValueError, match=r"data\.xt_grid.*--set data\.xt_grid="):
        load_config("vaep", build=tmp_path, overrides=[f"data.xt_grid={value}"])


def test_vaep_without_its_own_xt_grid_fails(tmp_path):
    with pytest.raises(ValueError, match=r"data\.xt_grid"):
        vaep_cli.main(["all", "--build", str(tmp_path), *out_args(tmp_path)])


@pytest.mark.parametrize("model", sorted(CLIS))
@pytest.mark.parametrize("flag", ["reports", "exports"])
def test_build_refuses_outputs_inside_data_ml(model, flag, tmp_path):
    other = "exports" if flag == "reports" else "reports"
    # The flag under test stays at its default, which is inside data/ml.
    with pytest.raises(ValueError, match=f"--{flag} "):
        CLIS[model].main(["all", "--build", str(tmp_path), f"--{other}", str(tmp_path / other)])


def test_overrides_are_yaml_and_unknown_keys_are_named():
    cfg = load_config("similarity", overrides=["evaluate.min_half_minutes=225", "evaluate.sensitivity_minutes=[450]"])
    assert cfg["evaluate"]["min_half_minutes"] == 225 and cfg["evaluate"]["sensitivity_minutes"] == [450]
    for bad in ("evaluate.min_minutes=1", "nothing.here=1", "evaluate.seed.deeper=1"):
        with pytest.raises(ValueError, match=bad.split("=")[0]):
            load_config("similarity", overrides=[bad])


@pytest.fixture(scope="module")
def build_dir(tmp_path_factory):
    build = tmp_path_factory.mktemp("build")
    (build / "parquet").mkdir()
    make_shots(3000, seed=5, matches=100).to_parquet(build / "parquet" / "shots.parquet")
    return build


def small_config(tmp_path: Path, model: str) -> Path:
    cfg = load_config(model)
    cfg["cv"]["folds"] = 3
    cfg["bootstrap"].update(n_boot=40, coef_boot=4)
    cfg["learning_curve"].update(fractions=[0.5, 1.0], repeats=2)
    if "tuning" in cfg:
        cfg["tuning"].update(n_trials=2, cv_folds=3)
    path = tmp_path / f"{model}.yaml"
    path.write_text(yaml.safe_dump(cfg), encoding="utf-8")
    return path


@pytest.mark.parametrize("model", ["xg", "xgot"])
def test_full_run_on_another_build_leaves_the_committed_models_alone(model, build_dir, tmp_path):
    before = committed_files()
    extra = ["--no-cache"] if model == "xg" else []
    CLIS[model].main(
        [
            "all",
            "--config",
            str(small_config(tmp_path, model)),
            "--build",
            str(build_dir),
            "--set",
            "data.scope=synthetic-frozen",
            *out_args(tmp_path),
            *extra,
        ]
    )
    manifest = json.loads((tmp_path / "exports" / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["shipped_model_id"]
    metrics = json.loads((tmp_path / "reports" / "metrics.json").read_text(encoding="utf-8"))
    assert metrics["context"]["scope"] == "synthetic-frozen"
    assert committed_files() == before


@pytest.mark.parametrize("winner", ["lr", "xgb"])
def test_winner_ships_that_family_against_the_scores(winner, build_dir, tmp_path):
    # Fake scores that favour the other family.
    worse, better = ("logistic_regression", "xgboost") if winner == "lr" else ("xgboost", "logistic_regression")
    (tmp_path / "reports").mkdir()
    report = {"result": {"models": {worse: {"metrics": {"log_loss": 0.9}}, better: {"metrics": {"log_loss": 0.1}}}}}
    (tmp_path / "reports" / "metrics.json").write_text(json.dumps(report), encoding="utf-8")
    xg_cli.main(["export", "--build", str(build_dir), *out_args(tmp_path), "--no-cache", "--winner", winner])
    manifest = json.loads((tmp_path / "exports" / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["winner"] == winner
    assert manifest["shipped_model_id"] == manifest["models"][winner]


@pytest.mark.parametrize("ship", [None, "weighted_cosine", "noise_whitened_cosine"])
def test_ship_fixes_the_method_and_records_what_the_rule_picked(ship, tmp_path, monkeypatch):
    groups = [_group(seed=1, name="ST"), _group(seed=2, name="CB")]
    monkeypatch.setattr(similarity_cli, "load_groups", lambda cfg, minutes: groups)
    # Only the two servable methods, so the rule's own pick can always be exported: whitening, on this noisy data.
    monkeypatch.setattr(similarity_cli, "CANDIDATES", dict.fromkeys(export.SERVABLE))
    small = ["evaluate.n_boot=30", "evaluate.folds=3", "evaluate.curve_fractions=[1.0]", "evaluate.curve_repeats=1"]
    flags = [part for item in small for part in ("--set", item)]
    similarity_cli.main(["all", *flags, *out_args(tmp_path), *(["--ship", ship] if ship else [])])
    decision = json.loads((tmp_path / "reports" / "metrics.json").read_text(encoding="utf-8"))["evaluation"]["decision"]
    manifest = json.loads((tmp_path / "exports" / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["shipped"] == decision["shipped"]
    if ship is None:
        assert decision["shipped"] == "noise_whitened_cosine" and "fresh_choice" not in decision
    else:
        assert decision["shipped"] == ship and "fixed" in decision["reason"]
        assert decision["fresh_choice"] == "noise_whitened_cosine"


def write_duckdb(path: Path) -> None:
    rng = np.random.default_rng(1)
    matches = pd.DataFrame(
        {"match_id": range(1, 7), "match_date": [f"2015-09-{d:02d}" for d in range(1, 7)], "comp_season": "2_27"}
    )
    pairs = [(p, m) for p in range(1, 41) for m in range(1, 7)]
    player_match = pd.DataFrame(pairs, columns=["player_id", "match_id"]).assign(minutes=90.0)
    player_season = pd.DataFrame({"player_id": range(1, 41), "comp_season": "2_27", "position_group": "ST"})
    rate = rng.gamma(4.0, 0.5, size=41)
    metric = pd.DataFrame(
        [(p, m, name, float(rng.poisson(rate[p])), "2_27") for p, m in pairs for name in ("goals_a", "goals_b")],
        columns=["player_id", "match_id", "metric_id", "total", "comp_season"],
    )
    con = duckdb.connect(str(path))
    for name, frame in {
        "matches": matches,
        "player_match": player_match,
        "player_season": player_season,
        "player_match_metric": metric,
    }.items():
        con.register("frame", frame)
        con.execute(f"CREATE TABLE {name} AS SELECT * FROM frame")
        con.unregister("frame")
    con.close()


def test_metrics_limits_the_priors_and_names_an_unknown_id(tmp_path):
    write_duckdb(tmp_path / "scoutlens.duckdb")
    args = ["all", "--build", str(tmp_path), *out_args(tmp_path)]
    shrinkage_cli.main([*args, "--metrics", "goals_b"])
    priors = json.loads((tmp_path / "exports" / "priors.json").read_text(encoding="utf-8"))
    assert list(priors["metrics"]) == ["goals_b"]
    report = json.loads((tmp_path / "reports" / "metrics.json").read_text(encoding="utf-8"))
    assert [r["metric_id"] for r in report["evaluation"]["rows"]] == ["goals_b"]
    with pytest.raises(ValueError, match="nonsense"):
        shrinkage_cli.main([*args, "--metrics", "goals_b,nonsense"])


def test_no_doc_writes_exports_and_reports_only(tmp_path, monkeypatch):
    rng = np.random.default_rng(3)
    centres = np.eye(3, 4) * 4
    z = np.vstack([c + rng.normal(0, 0.3, size=(n, 4)) for c, n in zip(centres, (30, 20, 12))])
    frame = pd.DataFrame(
        {
            "comp_season": "c",
            "player_id": range(len(z)),
            "name": "p",
            "position_group": "ST",
            "minutes": 900.0,
            "z": [row.tolist() for row in z],
        }
    )
    frame.to_parquet(tmp_path / "player_vectors.parquet")
    (tmp_path / "vector_dims.json").write_text(json.dumps({"ST": ["a", "b", "c", "d"]}), encoding="utf-8")
    cfg = load_config("roles")
    cfg["stability"].update(n_subsamples=6, n_null=6)
    monkeypatch.setattr(roles_run, "load_config", lambda model: cfg)
    doc = tmp_path / "doc.md"
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "ml roles",
            "--parquet",
            str(tmp_path),
            "--scope",
            "synthetic",
            "--doc",
            str(doc),
            "--no-doc",
            *out_args(tmp_path),
        ],
    )
    roles_run.main()
    assert not doc.exists()
    assert (tmp_path / "exports" / "roles.json").exists()
    assert (tmp_path / "reports" / "metrics.json").exists()
