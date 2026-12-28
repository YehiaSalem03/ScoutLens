"""Fit and export the midfield split.

    python -m ml midfield --parquet ../build/parquet [--exports DIR]

Reads midfield_style.parquet from the pipeline's Parquet directory and writes exports/midfield/midfield.json. Rebuild
the pipeline afterwards so midfielders get their group and rating from the new centroids.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from .fit import fit, load_style, write_export

ML_ROOT = Path(__file__).resolve().parents[2]


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="ml midfield", description=__doc__)
    parser.add_argument("--parquet", required=True)
    parser.add_argument("--exports", default=str(ML_ROOT / "exports" / "midfield"))
    args = parser.parse_args(argv)

    payload = fit(load_style(Path(args.parquet)))
    write_export(Path(args.exports), payload)
    sizes = ", ".join(f"{group} {n}" for group, n in payload["sizes"].items())
    print(f"{payload['midfield_id']}: {payload['players']} midfielders ({sizes})")
