"""Retrieval benchmark tests on synthetic vectors only (no StatsBomb rows)."""

import json
import re
from pathlib import Path

import numpy as np
import pandas as pd

from ml.similarity import benchmark, data, export, speed
from ml.similarity.card import build_card
from ml.similarity.scorers import CANDIDATES, Training, noise_root


def _group(n=40, d=5, noisy_dim=0, noise=3.0, seed=1, name="ST"):
    """True profiles plus half-season noise that is large in one dimension and small elsewhere."""
    rng = np.random.default_rng(seed)
    truth = rng.normal(0, 1, size=(n, d))
    sd = np.full(d, 0.3)
    sd[noisy_dim] = noise
    halves = np.stack([truth + rng.normal(0, 1, size=(n, d)) * sd for _ in range(2)], axis=1)
    return data.GroupHalves(
        group=name,
        dims=[f"m{i}" for i in range(d)],
        key_mask=np.array([i == 1 for i in range(d)]),
        player_ids=np.arange(n),
        minutes=np.full((n, 2), 900.0),
        z_full=halves.mean(axis=1),
        z_half=halves,
        reconstruction_error=0.0,
    )


def test_noise_whitening_beats_cosine_when_one_dimension_is_noise():
    g = _group()
    ranks = benchmark.group_ranks(g, ["weighted_cosine", "noise_whitened_cosine"], seed=3, folds=5)
    top5 = {k: float((v <= 5).mean()) for k, v in ranks.items()}
    assert top5["noise_whitened_cosine"] > top5["weighted_cosine"]
    # ranks are 1-based and bounded by the gallery size
    assert all(v.min() >= 1 and v.max() <= len(g.player_ids) for v in ranks.values())


def test_noiseless_halves_are_found_first():
    g = _group(noise=0.0)
    g = data.GroupHalves(**{**g.__dict__, "z_half": np.stack([g.z_full, g.z_full], axis=1)})
    ranks = benchmark.group_ranks(g, ["cosine", "euclidean"], seed=1, folds=4)
    assert all((v == 1).all() for v in ranks.values())


def test_evaluate_is_deterministic_and_reports_paired_differences():
    groups = [_group(seed=1, name="ST"), _group(seed=2, name="CB")]
    names = list(CANDIDATES)
    a = benchmark.evaluate(
        groups,
        names,
        seed=5,
        n_boot=60,
        folds=4,
        baseline="weighted_cosine",
        cosine_scored=["weighted_cosine", "noise_whitened_cosine"],
    )
    b = benchmark.evaluate(
        groups,
        names,
        seed=5,
        n_boot=60,
        folds=4,
        baseline="weighted_cosine",
        cosine_scored=["weighted_cosine", "noise_whitened_cosine"],
    )
    assert json.dumps(a, sort_keys=True, default=float) == json.dumps(b, sort_keys=True, default=float)
    assert "paired" in a["models"]["cosine"] and not a["models"]["weighted_cosine"]["paired"]
    assert a["n_queries"] == 160
    lo, hi = a["models"]["cosine"]["recall"]["recall@5"]["lo"], a["models"]["cosine"]["recall"]["recall@5"]["hi"]
    assert lo <= a["models"]["cosine"]["recall"]["recall@5"]["estimate"] <= hi


def _paired(est, lo, hi):
    return {"estimate": est, "lo": lo, "hi": hi, "excludes_zero": lo > 0 or hi < 0}


def _models(**qual):
    out = {"base": {"recall": {"recall@5": {"estimate": 0.5}}, "paired": {}}}
    for name, (r5, p1, p5) in qual.items():
        out[name] = {"recall": {"recall@5": {"estimate": r5}}, "paired": {"recall@1": p1, "recall@5": p5}}
    return out


def test_decision_keeps_baseline_without_a_clear_winner():
    models = _models(a=(0.6, _paired(0.05, -0.02, 0.1), _paired(0.1, 0.03, 0.15)))
    out = benchmark.decide(models, "base", [], {})
    assert out["shipped"] == "base" and out["qualifying"] == []


def test_decision_prefers_cosine_scored_when_tied_with_the_best():
    win = _paired(0.05, 0.01, 0.09)
    models = _models(dist=(0.7, win, win), cos=(0.68, win, win))
    tie = {"cos": {"recall@1": _paired(-0.01, -0.05, 0.03), "recall@5": _paired(-0.02, -0.06, 0.02)}}
    assert benchmark.decide(models, "base", ["cos"], tie)["shipped"] == "cos"
    apart = {"cos": {"recall@1": _paired(-0.01, -0.05, 0.03), "recall@5": _paired(-0.05, -0.09, -0.01)}}
    assert benchmark.decide(models, "base", ["cos"], apart)["shipped"] == "dist"


def test_whitening_export_matches_the_candidate_and_holds_no_player_rows(tmp_path):
    g = _group(n=30, seed=4)
    whitening, parity = export.build_whitening([g], parity_rows=4, seed=1)
    w = np.asarray(whitening["ST"]["w"])
    assert np.allclose(w, w.T, atol=1e-8)
    diff = g.z_half[:, 0, :] - g.z_half[:, 1, :]
    root = noise_root(Training(z_full=g.z_full, half_diff=diff, key_mask=g.key_mask))
    assert np.allclose(w, root, atol=1e-8)
    z, zw = np.asarray(parity["ST"]["z"]), np.asarray(parity["ST"]["zw"])
    assert np.allclose(zw, z @ w.T, atol=1e-9)
    assert set(whitening["ST"]) == {"dims", "n_players", "w"}
    assert export.similarity_id(whitening) == export.similarity_id(json.loads(json.dumps(whitening)))
    cfg = {"data": {"scope": "t"}, "evaluate": {"seed": 1, "min_half_minutes": 1}, "export": {"parity_rows": 3}}
    manifest = export.write_exports([g], cfg, {"shipped": "noise_whitened_cosine", "reason": "r"}, tmp_path)
    assert manifest["similarity_id"].startswith("sim-nwc-") and (tmp_path / "whitening.json").exists()
    base = export.write_exports([g], cfg, {"shipped": "weighted_cosine", "reason": "r"}, tmp_path)
    assert base["similarity_id"] == "none" and not (tmp_path / "whitening.json").exists()


def test_half_vectors_follow_the_pipeline_recipe():
    """Season z recomputed from per-match counts equals the exported z; halves are the parity of the player's own match number."""
    rng = np.random.default_rng(0)
    players = list(range(1, 13))
    rows, cnt = [], []
    for p in players:
        for m in range(6):
            rows.append(
                {
                    "player_id": p,
                    "match_id": p * 100 + m,
                    "match_date": f"2016-01-{m + 1:02d}",
                    "minutes": 90.0,
                    "position_group": "ST",
                }
            )
            for metric in ("a", "b"):
                cnt.append(
                    {
                        "player_id": p,
                        "match_id": p * 100 + m,
                        "metric_id": metric,
                        "total": float(rng.poisson(2 + p % 3)),
                    }
                )
    matches, counts = pd.DataFrame(rows), pd.DataFrame(cnt)
    per90 = counts.groupby(["player_id", "metric_id"])["total"].sum().unstack() * 90.0 / 540.0
    z = (per90 - per90.mean()) / per90.std(ddof=0)
    vectors = pd.DataFrame(
        {
            "comp_season": "c",
            "player_id": players,
            "position_group": "ST",
            "z": [z.loc[p].to_numpy() for p in players],
        }
    )
    g = data.build_group_halves("ST", ["a", "b"], ["a"], vectors, matches, counts, "c")
    assert g is not None and g.reconstruction_error < 1e-9
    assert g.key_mask.tolist() == [True, False] and np.allclose(g.minutes, 270.0)
    # The two halves together carry the season total: mean of the half per-90s equals the season per-90 (equal minutes).
    assert np.allclose(g.z_half.mean(axis=1), g.z_full, atol=1e-9)
    assert len(data.eligible(g, 300).player_ids) == 0 and len(data.eligible(g, 200).player_ids) == 12


def test_card_renders_every_candidate():
    groups = [_group(seed=1), _group(seed=2, name="CB")]
    names = list(CANDIDATES)
    res = benchmark.evaluate(
        groups, names, seed=1, n_boot=30, folds=3, baseline="weighted_cosine", cosine_scored=["weighted_cosine"]
    )
    curve = benchmark.learning_curve(groups, ["weighted_cosine"], 1, 3, [0.5, 1.0], 2)
    summary = {
        "scope": "t",
        "min_half_minutes": 450,
        "n_boot": 30,
        "similarity_id": "none",
        "decision_rule": {"baseline": "weighted_cosine", "text": "t"},
        "evaluation": res,
        "learning_curve": curve,
        "sensitivity": [
            {
                "min_half_minutes": 450,
                "n_players": 80,
                "baseline_recall5": 0.5,
                "shipped_recall5": 0.5,
                "paired_recall5": None,
            }
        ],
    }
    card = build_card(summary)
    assert "# Model card" in card and "Noise-whitened cosine" in card and "recall@5" in card


def test_speed_constants_are_the_ones_the_api_uses():
    ts = (Path(__file__).parents[3] / "packages" / "shared" / "src" / "ball-speed.ts").read_text(encoding="utf-8")
    declared = dict(re.findall(r"(minCarryMetres|minCarrySeconds|quantile|minCarries|minHalfCarries): ([\d.]+)", ts))
    assert {k: float(v) for k, v in declared.items()} == {
        "minCarryMetres": speed.MIN_CARRY_METRES,
        "minCarrySeconds": speed.MIN_CARRY_SECONDS,
        "quantile": speed.QUANTILE,
        "minCarries": speed.MIN_CARRIES,
        "minHalfCarries": speed.MIN_HALF_CARRIES,
    }


def test_carry_figures_time_a_run_to_the_next_event(tmp_path):
    rows = []
    for match in (1, 2):
        for n in range(10):
            # 20 units of the 120-unit pitch is 17.5 m, over 2.5 s; the next one is too short to count.
            start = n * 10_000
            rows += [
                (match, 1, 4 * n, 7, "Carry", start, 10, 40, 30, 40),
                (match, 1, 4 * n + 1, 7, "Pass", start + 2500, 30, 40, 50, 40),
                (match, 1, 4 * n + 2, 7, "Carry", start + 3000, 10, 40, 15, 40),
                (match, 1, 4 * n + 3, 7, "Pass", start + 6000, 15, 40, 20, 40),
            ]
    cols = ["match_id", "period", "idx", "player_id", "type", "t_ms", "x", "y", "end_x", "end_y"]
    pd.DataFrame(rows, columns=cols).to_parquet(tmp_path / "events.parquet")
    halves = pd.DataFrame({"player_id": [7, 7], "match_id": [1, 2], "half": [0, 1]})
    season, by_half = speed.carry_figures((tmp_path / "*.parquet").as_posix(), halves)
    assert season.loc[7] == 7.0
    assert by_half.loc[7].tolist() == [7.0, 7.0]


def test_speed_helps_find_a_player_it_tells_apart():
    g = _group(noise=3.0, d=3)
    rng = np.random.default_rng(5)
    truth = rng.normal(6, 1, size=len(g.player_ids))
    halves = pd.DataFrame({0: truth + rng.normal(0, 0.05, len(truth)), 1: truth + rng.normal(0, 0.05, len(truth))})
    ranks, noise = speed.speed_ranks(g, pd.Series(truth), halves, seed=3, folds=5)
    assert (ranks[speed.SHIPPED] <= 1).mean() > (ranks[0.0] <= 1).mean()
    assert noise < 0.2


def test_speed_report_says_when_it_neither_helps_nor_hurts():
    figure = pd.Series(np.arange(40.0))
    figure.loc[0] = np.nan
    halves = pd.DataFrame({0: figure, 1: figure + np.random.default_rng(2).normal(0, 4, 40)})
    result = speed.evaluate([_group(), _group(name="GK")], figure, halves, seed=1, folds=5, n_boot=50)
    assert result["n_players"] == 40
    assert result["per_group"]["ST"]["without_figure"] == 1
    assert "GK" not in result["per_group"]
    assert "| recall@5 |" in speed.render(result)
