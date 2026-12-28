"""xT grid tests: a hand-solved toy, shape/edge cases, and a socceraction cross-check.

The cross-check loads socceraction's own `xthreat.py` by file path with its schema
dependencies stubbed: socceraction 1.5.3 pins pandera/numpy/pandas versions that have no
Python 3.14 wheels, and only its solver (plain numpy/pandas) is being compared.
"""

import importlib.util
import sys
import types

import numpy as np
import pandas as pd
import pytest

from ml.xt.data import moves_from_events
from ml.xt.export import grid_payload
from ml.xt.grid import cell_index, fit_xt

# Largest |ours - socceraction| allowed per cell. Both run the same Jacobi update and stop
# on the same sweep (eps 1e-5), so they differ only by float summation order (~1e-16);
# 1e-9 leaves headroom without hiding a real formulation difference (those show up at 1e-3).
CROSSCHECK_TOLERANCE = 1e-9


def _moves(rows):
    return pd.DataFrame(rows, columns=["x", "y", "end_x", "end_y", "success"])


def _shots(rows):
    return pd.DataFrame(rows, columns=["x", "y", "is_goal"])


# 2 x 2 grid on a 120 x 80 pitch. Cell centres: A (30,20), B (90,20), C (30,60), D (90,60).
A, B = (30, 20), (90, 20)


def test_cell_index_layout_and_clipping():
    # 12 x 8: row = y bin, col = x bin, flat = row * 12 + col
    assert cell_index(0, 0) == 0
    assert cell_index(119.9, 0) == 11
    assert cell_index(0, 79.9) == 7 * 12
    assert cell_index(60, 40) == 4 * 12 + 6
    # Exactly on the far edge or beyond clips to the last cell, never an out-of-range index.
    assert cell_index(120, 80) == 8 * 12 - 1
    assert cell_index(-5, -5) == 0


def test_two_by_two_toy_grid_hand_solved():
    # B: 2 shots, 1 goal -> p_goal 0.5. A: 2 moves (A->B ok, one failed), no shots.
    # B: 2 moves (B->A ok, one failed) + 2 shots -> p_shot = p_move = 0.5.
    shots = _shots([(*B, True), (*B, False)])
    moves = _moves([(*A, *B, True), (*A, *B, False), (*B, *A, True), (*B, *A, False)])
    # xT_B = 0.5*0.5 + 0.5*(0.5*xT_A) ; xT_A = 1.0*(0.5*xT_B)
    # => xT_B = 0.25 / (1 - 0.125) = 2/7 ; xT_A = 1/7 ; C, D never visited = 0
    fit = fit_xt(moves, shots, l=2, w=2, eps=1e-13)
    assert fit.grid.shape == (2, 2)
    np.testing.assert_allclose(fit.grid, [[1 / 7, 2 / 7], [0.0, 0.0]], atol=1e-10)
    assert fit.n_moves == 4 and fit.n_successful_moves == 2 and fit.n_shots == 2 and fit.n_goals == 1


def test_all_failed_moves_leave_only_the_shot_term():
    # No successful move anywhere: value is just p_shot * p_goal in the shooting cell.
    shots = _shots([(*B, True), (*B, False), (*B, False), (*B, False)])
    moves = _moves([(*B, *A, False)] * 4)
    fit = fit_xt(moves, shots, l=2, w=2, eps=1e-13)
    # p_shot = 4/8, p_goal = 1/4
    np.testing.assert_allclose(fit.grid, [[0.0, 0.125], [0.0, 0.0]], atol=1e-12)


def test_moves_from_events_rules():
    events = pd.DataFrame(
        {
            "type": ["Pass", "Pass", "Carry", "Shot", "Pass"],
            "outcome": ["Complete", "Incomplete", None, "Goal", "Complete"],
            "x": [10.0, 10.0, 20.0, 100.0, 5.0],
            "y": [10.0, 10.0, 20.0, 40.0, 5.0],
            "end_x": [30.0, 30.0, 25.0, None, None],  # last pass has no end point
            "end_y": [10.0, 10.0, 25.0, None, None],
        }
    )
    moves = moves_from_events(events)
    # Shot is not a move; the pass with no end coordinate is dropped.
    assert moves["success"].tolist() == [True, False, True]


def test_export_payload_shape():
    shots = _shots([(*B, True), (*B, False)])
    moves = _moves([(*A, *B, True), (*B, *A, True)])
    payload = grid_payload(fit_xt(moves, shots), "unit", 1e-5)
    assert len(payload["values"]) == 8 and len(payload["values"][0]) == 12
    assert payload["grid_id"].startswith("xt-")
    assert payload["l"] == 12 and payload["w"] == 8


def _load_socceraction_xthreat():
    spec = importlib.util.find_spec("socceraction")
    if spec is None or not spec.submodule_search_locations:
        pytest.skip("socceraction not installed (see requirements-crosscheck.txt)")
    root = spec.submodule_search_locations[0]

    class _Generic:
        def __class_getitem__(cls, item):
            return cls

    stubs = {
        "pandera": types.ModuleType("pandera"),
        "pandera.typing": types.ModuleType("pandera.typing"),
        "socceraction": types.ModuleType("socceraction"),
        "socceraction.spadl": types.ModuleType("socceraction.spadl"),
        "socceraction.spadl.schema": types.ModuleType("socceraction.spadl.schema"),
    }
    stubs["pandera.typing"].DataFrame = _Generic
    stubs["pandera.typing"].Series = _Generic
    stubs["socceraction.spadl.schema"].SPADLSchema = object
    stubs["socceraction"].__path__ = [root]
    stubs["socceraction.spadl"].__path__ = [f"{root}/spadl"]
    saved = {name: sys.modules.get(name) for name in [*stubs, "socceraction.spadl.config", "socceraction.xthreat"]}
    sys.modules.update(stubs)
    try:
        for name, rel in (("socceraction.spadl.config", "spadl/config.py"), ("socceraction.xthreat", "xthreat.py")):
            file_spec = importlib.util.spec_from_file_location(name, f"{root}/{rel}")
            module = importlib.util.module_from_spec(file_spec)
            sys.modules[name] = module
            file_spec.loader.exec_module(module)
        return sys.modules["socceraction.xthreat"], sys.modules["socceraction.spadl.config"]
    finally:
        for name, mod in saved.items():
            if mod is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = mod


def test_matches_socceraction_expected_threat(capsys):
    xthreat, config = _load_socceraction_xthreat()
    rng = np.random.default_rng(7)
    n_moves, n_shots = 6000, 600
    # Attacking-biased starts, short forward-ish moves: enough structure for a non-trivial grid.
    sx, sy = rng.uniform(0, 120, n_moves), rng.uniform(0, 80, n_moves)
    ex = np.clip(sx + rng.normal(6, 14, n_moves), 0, 119.99)
    ey = np.clip(sy + rng.normal(0, 10, n_moves), 0, 79.99)
    moves = pd.DataFrame({"x": sx, "y": sy, "end_x": ex, "end_y": ey, "success": rng.random(n_moves) < 0.8})
    hx, hy = rng.uniform(70, 120, n_shots), rng.uniform(15, 65, n_shots)
    shots = pd.DataFrame({"x": hx, "y": hy, "is_goal": rng.random(n_shots) < (hx / 120) ** 6 * 0.4})

    ours = fit_xt(moves, shots, l=12, w=8, eps=1e-5)

    # Hand our data to socceraction in its SPADL frame (105 x 68 m, shot/pass types, result ids).
    to_m_x, to_m_y = 105 / 120, 68 / 80
    types_ = config.actiontypes
    spadl = pd.concat(
        [
            pd.DataFrame(
                {
                    "type_id": types_.index("pass"),
                    "result_id": np.where(
                        moves["success"], config.results.index("success"), config.results.index("fail")
                    ),
                    "start_x": moves["x"] * to_m_x,
                    "start_y": moves["y"] * to_m_y,
                    "end_x": moves["end_x"] * to_m_x,
                    "end_y": moves["end_y"] * to_m_y,
                }
            ),
            pd.DataFrame(
                {
                    "type_id": types_.index("shot"),
                    "result_id": np.where(
                        shots["is_goal"], config.results.index("success"), config.results.index("fail")
                    ),
                    "start_x": shots["x"] * to_m_x,
                    "start_y": shots["y"] * to_m_y,
                    "end_x": shots["x"] * to_m_x,
                    "end_y": shots["y"] * to_m_y,
                }
            ),
        ],
        ignore_index=True,
    )
    reference = xthreat.ExpectedThreat(l=12, w=8, eps=1e-5).fit(spadl)
    capsys.readouterr()  # socceraction prints its iteration count
    assert ours.grid.max() > 0.01  # a degenerate all-zero grid would pass trivially
    # socceraction puts the origin at the top-left (row 0 = high y); ours starts at y = 0, so flip its rows.
    np.testing.assert_allclose(ours.grid, reference.xT[::-1], atol=CROSSCHECK_TOLERANCE)
