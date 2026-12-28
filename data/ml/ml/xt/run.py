"""Fit and export the xT grid.

    python -m ml.xt.run --parquet ../build/parquet --scope pl1516

Reads events/ and shots.parquet from the pipeline's Parquet directory and writes
exports/xt/xt_grid.json (a 12 x 8 grid of numbers: no StatsBomb rows).
"""

from __future__ import annotations

import argparse
from pathlib import Path

from .data import load_moves, load_shots
from .export import write_grid
from .grid import DEFAULT_EPS, fit_xt

ML_ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", required=True, help="pipeline Parquet dir (events/, shots.parquet)")
    parser.add_argument("--scope", required=True)
    parser.add_argument("--exports", default=str(ML_ROOT / "exports" / "xt"))
    args = parser.parse_args()

    parquet = Path(args.parquet)
    fit = fit_xt(load_moves(parquet / "events"), load_shots(parquet / "shots.parquet"))
    payload = write_grid(Path(args.exports), fit, args.scope, DEFAULT_EPS)
    print(f"{payload['grid_id']}: {fit.n_moves} moves, {fit.n_shots} shots, {fit.iterations} sweeps")


if __name__ == "__main__":
    main()
