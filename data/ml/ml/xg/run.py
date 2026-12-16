"""Train, evaluate, export and write the card in one command (kept for older scripts).

    python -m ml.xg.run --shots ../build/parquet/shots.parquet --scope pl1516

Same as `python -m ml xg all`: writes reports/xg/* and exports/xg/*.
"""
from __future__ import annotations

import sys

from .cli import main

if __name__ == "__main__":
    main(["all", *sys.argv[1:]])
