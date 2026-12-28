"""Midfield split tests, on invented players only."""

import json

import numpy as np
import pandas as pd
import pytest

from ml.midfield.cli import main
from ml.midfield.fit import MEASURES, STYLE_FILE, fit, load_style


def _players(sixes=24, eights=20, seed=5) -> pd.DataFrame:
    """Two separated styles: sixes sit deep and defend, eights get forward and create."""
    rng = np.random.default_rng(seed)
    rows = [(45.0, 0.30, 0.04, 0.08)] * sixes + [(65.0, 0.15, 0.12, 0.16)] * eights
    values = np.array(rows) + rng.normal(0, [1.0, 0.01, 0.005, 0.005], size=(len(rows), 4))
    df = pd.DataFrame(values, columns=MEASURES)
    df.insert(0, "player_id", range(1, len(rows) + 1))
    df.insert(0, "comp_season", "1_1")
    return df


def test_the_six_is_the_group_that_defends_more():
    out = fit(_players())
    assert out["sizes"] == {"MID6": 24, "MID8": 20}
    defend = MEASURES.index("defend_share")
    assert out["centroids"]["MID6"][defend] > out["centroids"]["MID8"][defend]
    assert out["measures"] == MEASURES
    assert out["players"] == 44


def test_standardises_with_the_sample_sd():
    df = _players()
    out = fit(df)
    assert out["mean"] == pytest.approx(df[MEASURES].mean().tolist(), abs=1e-7)
    assert out["sd"] == pytest.approx(df[MEASURES].std(ddof=1).tolist(), abs=1e-7)


def test_is_the_same_on_every_run_and_hashes_its_numbers(tmp_path):
    df = _players()
    df.to_parquet(tmp_path / STYLE_FILE)
    shuffled = tmp_path / "shuffled"
    shuffled.mkdir()
    df.sample(frac=1, random_state=1).to_parquet(shuffled / STYLE_FILE)
    a, b = fit(load_style(tmp_path)), fit(load_style(shuffled))
    assert a == b
    assert a["midfield_id"].startswith("midfield-")
    assert fit(_players(seed=6))["midfield_id"] != a["midfield_id"]


def test_refuses_a_missing_measure():
    df = _players()
    df.loc[0, "height"] = np.nan
    with pytest.raises(ValueError):
        fit(df)


def test_cli_writes_the_export(tmp_path):
    _players().to_parquet(tmp_path / STYLE_FILE)
    main(["--parquet", str(tmp_path), "--exports", str(tmp_path / "out")])
    out = json.loads((tmp_path / "out" / "midfield.json").read_text(encoding="utf-8"))
    assert set(out["centroids"]) == {"MID6", "MID8"}
    assert "player_id" not in json.dumps(out)
