"""Role clustering tests, on synthetic vectors only (no StatsBomb rows)."""

import json

import numpy as np
import pandas as pd
import pytest

from ml.roles.data import group_matrix, load_dims, load_vectors
from ml.roles.export import build_payload, roles_id
from ml.roles.kmeans import MIN_CLUSTER_SIZE, MIN_GROUP_SIZE, fit_group, k_candidates
from ml.roles.validation import render_markdown, render_typical_players


def _blobs(sizes=(30, 20, 12), seed=3):
    """Three well-separated Gaussian blobs in 4 dimensions, largest first."""
    rng = np.random.default_rng(seed)
    centres = np.array([[4, 0, 0, 0], [0, 4, 0, 0], [0, 0, 4, 4]], dtype=float)
    z = np.vstack([c + rng.normal(0, 0.3, size=(n, 4)) for c, n in zip(centres, sizes)])
    truth = np.repeat(np.arange(len(sizes)), sizes)
    return z, truth


def test_recovers_separated_blobs_and_picks_k3():
    z, truth = _blobs()
    fit = fit_group(z)
    assert fit.k == 3
    assert not fit.k_pinned
    # canonical numbering is by size, so cluster i is blob i
    assert fit.sizes == [30, 20, 12]
    assert (fit.labels == truth).all()
    assert fit.silhouette > 0.8
    assert fit.silhouette == fit.silhouette_by_k[3]


def test_is_deterministic_for_a_seed():
    z, _ = _blobs()
    a, b = fit_group(z), fit_group(z)
    assert (a.labels == b.labels).all()
    assert np.array_equal(a.centroids, b.centroids)
    assert a.silhouette_by_k == b.silhouette_by_k


def test_numbering_does_not_depend_on_row_order():
    z, truth = _blobs()
    order = np.random.default_rng(9).permutation(len(z))
    a, b = fit_group(z), fit_group(z[order])
    # the same players land in the same numbered role whatever order the rows arrive in
    assert (b.labels == a.labels[order]).all()


def test_group_too_small_gets_no_roles():
    z = np.random.default_rng(0).normal(size=(MIN_GROUP_SIZE - 1, 3))
    assert fit_group(z) is None
    assert k_candidates(MIN_GROUP_SIZE - 1) == []


def test_pinned_k_is_used_and_flagged():
    z, _ = _blobs()
    fit = fit_group(z, pinned_k=4)
    assert fit.k == 4 and fit.k_pinned
    assert fit.silhouette == fit.silhouette_by_k[4]
    assert fit.silhouette_by_k[3] > fit.silhouette  # the override is visible next to the score it beat


def test_pinned_k_outside_candidates_is_an_error():
    z, _ = _blobs()
    with pytest.raises(ValueError):
        fit_group(z, pinned_k=2)


def test_candidate_k_is_capped_by_min_cluster_size():
    assert k_candidates(MIN_CLUSTER_SIZE * 3 - 1) == []
    assert k_candidates(MIN_CLUSTER_SIZE * 3) == [3]
    assert k_candidates(MIN_CLUSTER_SIZE * 6) == [3, 4, 5, 6]


def test_a_k_that_isolates_outliers_is_never_chosen():
    rng = np.random.default_rng(5)
    body = np.vstack([rng.normal(0, 0.4, size=(30, 3)), rng.normal(4, 0.4, size=(30, 3))])
    outliers = rng.normal(20, 0.1, size=(3, 3))  # a 3-player cluster is not a role
    fit = fit_group(np.vstack([body, outliers]))
    assert fit is None or min(fit.sizes) >= MIN_CLUSTER_SIZE


def _payload(labels=None):
    z, _ = _blobs()
    fit = fit_group(z)
    dims = {"ST": ["a", "b", "c", "d"]}
    return fit, dims, build_payload({"ST": fit}, dims, labels or {}, "test", {})


def test_payload_defaults_labels_and_hashes_content():
    fit, _, payload = _payload()
    g = payload["groups"]["ST"]
    assert g["labels"] == ["ST role 1", "ST role 2", "ST role 3"]
    assert g["dims"] == ["a", "b", "c", "d"]
    assert len(g["centroids"]) == 3 and len(g["centroids"][0]) == 4
    assert payload["roles_id"] == roles_id(payload["groups"])
    _, _, relabelled = _payload({"ST": {"labels": ["Poacher", "Winger", "Target man"]}})
    assert relabelled["groups"]["ST"]["labels"][0] == "Poacher"
    assert relabelled["roles_id"] != payload["roles_id"]


def test_parquet_round_trip_and_dimension_guard(tmp_path):
    z, _ = _blobs(sizes=(10, 9, 8))
    df = pd.DataFrame(
        {
            "comp_season": "9001_1",
            "player_id": np.arange(len(z)),
            "name": [f"P{i}" for i in range(len(z))],
            "position_group": "ST",
            "minutes": 1000.0,
            "z": [row.tolist() for row in z],
        }
    )
    df.to_parquet(tmp_path / "player_vectors.parquet")
    (tmp_path / "vector_dims.json").write_text(json.dumps({"ST": ["a", "b", "c", "d"]}))
    rows, mat = group_matrix(load_vectors(tmp_path), "ST", len(load_dims(tmp_path)["ST"]))
    assert mat.shape == (27, 4) and len(rows) == 27
    with pytest.raises(ValueError):
        group_matrix(load_vectors(tmp_path), "ST", 5)


def _rendered():
    z, _ = _blobs()
    fit = fit_group(z)
    dims = {"ST": ["a", "b", "c", "d"]}
    labels = {"ST": {"labels": ["Poacher", "Winger", "Target man"]}}
    payload = build_payload({"ST": fit}, dims, labels, "test", {})
    rows = pd.DataFrame({"name": [f"Zed Name{i}" for i in range(len(z))], "comp_season": "9001_1", "minutes": 1234.0})
    public = render_markdown({"ST": fit}, {"ST": rows}, dims, labels, payload, {})
    review = render_typical_players({"ST": fit}, {"ST": rows}, {"ST": z}, payload)
    return public, review


def test_public_validation_markdown_has_roles_but_no_player_names():
    public, _ = _rendered()
    assert "### ST 1: Poacher" in public and "Silhouette by k" in public
    # role 1 is the blob in dimension a: "a" must be its strongest dimension
    assert "Strongest: a +" in public.split("### ST 1: Poacher")[1].split("###")[0]
    assert "Zed" not in public and "Typical player |" not in public
    # it says where a reviewer finds the names
    assert "data/review/roles-typical-players.md" in public


def test_typical_players_go_to_the_review_text():
    _, review = _rendered()
    assert "### ST 1: Poacher" in review
    assert review.count("| Zed Name") == 3 * 5
    # role 1 is the first blob: only its members (rows 0 to 29) are listed under it
    first = review.split("### ST 1: Poacher")[1].split("###")[0]
    listed = [int(line.split("Zed Name")[1].split(" |")[0]) for line in first.splitlines() if "Zed Name" in line]
    assert len(listed) == 5 and all(i < 30 for i in listed)


def test_stability_reports_aggregates_only_and_separates_blobs_from_noise():
    from ml.roles.stability import group_report

    z, _ = _blobs()
    fit = fit_group(z)
    cfg = {
        "stability": {"n_subsamples": 12, "subsample_fraction": 0.8, "n_null": 6, "seed": 1},
        "gmm": {
            "covariance_type": "diag",
            "n_init": 2,
            "reg_covar": 1e-3,
            "ambiguous_below": 0.6,
            "secondary_at_least": 0.3,
            "seed": 1,
        },
    }
    committed = {"groups": {"ST": {"dims": ["a", "b", "c", "d"], "centroids": fit.centroids.tolist()}}}
    rep = group_report(z, fit, cfg, 0, committed, "ST", ["a", "b", "c", "d"])
    assert rep["n"] == len(z) and rep["k"] == 3
    assert rep["subsample"]["ari"]["mean"] > 0.95 and rep["subsample"]["k_same_share"] == 1.0
    assert rep["drift"]["ari"] == 1.0
    assert rep["soft"]["mean_top_share"] > 0.95 and rep["soft"]["ari_with_kmeans"] > 0.95
    assert [round(sum(row), 6) for row in rep["soft"]["mean_membership_by_role"]] == [1.0, 1.0, 1.0]
    # Only aggregates: nothing per player (lists are role-sized, never player-sized).
    flat = repr(rep)
    assert str(len(z)) in flat and len(rep["soft"]["mean_membership_by_role"]) == 3
    assert rep == group_report(z, fit, cfg, 0, committed, "ST", ["a", "b", "c", "d"])
    assert group_report(z, fit, cfg, 0, committed, "ST", ["x", "b", "c", "d"])["drift"] is None
