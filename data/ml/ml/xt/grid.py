"""Expected threat (xT) grid by value iteration (Karun Singh's formulation).

Design position: xT values a CELL by the long-run probability that possession starting
there ends in a goal, assuming the team keeps choosing between shooting and moving the way
the data says it does. Per cell:

    xT = p_shot * p_goal_given_shot + p_move * sum_over_cells(p_transition * xT(target))

where p_shot / p_move are the share of the team's attempts from that cell, and the
transition matrix counts only SUCCESSFUL moves (a failed move is a move attempted that
reaches no cell, so it adds nothing: its contribution is zero by construction, and
documented as such for `events.xt_added`). The update uses the previous sweep's values
(Jacobi), which is monotone from 0 and therefore converges from below.

The pitch is StatsBomb's 120 x 80 yards, already oriented so the acting team attacks
toward x = 120, so no flipping is needed here. Cell lookup is the one formula shared with
the Node applier (apply-models/xt.ts) and the SQL it generates; the three must stay in
step, and a Node test pins them to each other.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

PITCH_LENGTH = 120.0
PITCH_WIDTH = 80.0
# 12 x 8 is the plan's grid (D8): coarse enough for ~10k PL shots to fill every attacking cell.
GRID_L = 12
GRID_W = 8
# Convergence threshold on the largest per-cell change between sweeps. 1e-5 matches
# socceraction's default, so the cross-check stops on the same sweep as the reference.
DEFAULT_EPS = 1e-5
MAX_ITERATIONS = 10_000


def cell_index(x, y, l: int = GRID_L, w: int = GRID_W) -> np.ndarray:
    """Flat cell index `row * l + col` (row = y bin, col = x bin); out-of-pitch values clip to the edge."""
    col = np.clip(np.floor(np.asarray(x, dtype=float) / PITCH_LENGTH * l), 0, l - 1).astype(int)
    row = np.clip(np.floor(np.asarray(y, dtype=float) / PITCH_WIDTH * w), 0, w - 1).astype(int)
    return row * l + col


@dataclass(frozen=True)
class XtFit:
    grid: np.ndarray  # shape (w, l): grid[row_y, col_x]
    iterations: int
    n_moves: int
    n_successful_moves: int
    n_shots: int
    n_goals: int


def fit_xt(
    moves: pd.DataFrame,
    shots: pd.DataFrame,
    l: int = GRID_L,
    w: int = GRID_W,
    eps: float = DEFAULT_EPS,
) -> XtFit:
    """`moves`: x, y, end_x, end_y, success (bool). `shots`: x, y, is_goal (bool)."""
    cells = l * w
    m_start = cell_index(moves["x"], moves["y"], l, w)
    m_end = cell_index(moves["end_x"], moves["end_y"], l, w)
    ok = moves["success"].to_numpy(dtype=bool)
    s_cell = cell_index(shots["x"], shots["y"], l, w)
    goal = shots["is_goal"].to_numpy(dtype=bool)

    move_n = np.bincount(m_start, minlength=cells).astype(float)
    shot_n = np.bincount(s_cell, minlength=cells).astype(float)
    goal_n = np.bincount(s_cell[goal], minlength=cells).astype(float)

    attempts = move_n + shot_n
    p_shot = np.divide(shot_n, attempts, out=np.zeros(cells), where=attempts > 0)
    p_move = np.divide(move_n, attempts, out=np.zeros(cells), where=attempts > 0)
    p_goal = np.divide(goal_n, shot_n, out=np.zeros(cells), where=shot_n > 0)

    # Row = start cell, column = end cell, value = successful moves / ALL moves from the start.
    transition = np.zeros((cells, cells))
    np.add.at(transition, (m_start[ok], m_end[ok]), 1.0)
    transition = np.divide(transition, move_n[:, None], out=np.zeros_like(transition), where=move_n[:, None] > 0)

    immediate = p_shot * p_goal
    xt = np.zeros(cells)
    iterations = 0
    while iterations < MAX_ITERATIONS:
        nxt = immediate + p_move * (transition @ xt)
        diff = float(np.max(np.abs(nxt - xt)))
        xt = nxt
        iterations += 1
        if diff <= eps:
            break
    else:  # pragma: no cover - the update is a contraction for any real data
        raise RuntimeError(f"xT did not converge in {MAX_ITERATIONS} sweeps")

    return XtFit(
        grid=xt.reshape(w, l),
        iterations=iterations,
        n_moves=int(len(moves)),
        n_successful_moves=int(ok.sum()),
        n_shots=int(len(shots)),
        n_goals=int(goal.sum()),
    )
