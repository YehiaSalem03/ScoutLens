"""One entry point for every model: `python -m ml <model> <command>`.

    python -m ml xg train|evaluate|export|card|all
    python -m ml xgot train|evaluate|export|card|all
    python -m ml vaep train|evaluate|export|card|all
    python -m ml shrinkage train|evaluate|export|card|all
    python -m ml finishing evaluate|card|all
    python -m ml nn train|evaluate|card|all   (needs torch: pip install -e .[dl])
    python -m ml xt --parquet ../build/parquet --scope pl1516
    python -m ml roles --parquet ../build/parquet --scope pl1516 [--report-only]
    python -m ml midfield --parquet ../build/parquet   the 6 and 8 split, fitted on the pipeline's style measures
    python -m ml similarity evaluate|export|card|all
    python -m ml all     every model that can run without extra arguments (xG and xGOT)
    python -m ml gate    refit and compare with the committed models and reports
    python -m ml frozen --frozen ../frozen --build ../build --freeze 2016-01-01   score the frozen models
    python -m ml case-study --frozen ../frozen --build ../build --out FILE [--check]   the frozen picks, scored
    python -m ml type-test score|illustrate ...   the player type test (docs/type-test/PROTOCOL.md)

xg, xgot, vaep, shrinkage and similarity take `--build DIR` (read another build; --reports and --exports must then
be outside data/ml) and `--set key.path=value` (override a config value). Also: xg `--winner lr|xgb`, similarity
`--ship METHOD`, shrinkage `--metrics a,b,c`, roles `--no-doc`.
"""

from __future__ import annotations

import sys
from importlib import import_module

MODELS = {
    "xg": ("ml.xg.cli", "main"),
    "xgot": ("ml.xgot.cli", "main"),
    "vaep": ("ml.vaep.cli", "main"),
    "shrinkage": ("ml.shrinkage.cli", "main"),
    "finishing": ("ml.finishing.cli", "main"),
    "nn": ("ml.nn.cli", "main"),
    "xt": ("ml.xt.run", "main"),
    "roles": ("ml.roles.run", "main"),
    "midfield": ("ml.midfield.cli", "main"),
    "similarity": ("ml.similarity.cli", "main"),
    "frozen": ("ml.frozen.compare", "main"),
    "case-study": ("ml.casestudy.cli", "main"),
    "type-test": ("ml.typetest.cli", "main"),
}


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] == "gate":
        from ml.gate import main as gate_main

        gate_main(args[1:])
        return
    if args and args[0] == "all":
        main(["xg", "all", *args[1:]])
        main(["xgot", "all", *args[1:]])
        return
    if not args or args[0] not in MODELS:
        sys.exit(f"usage: python -m ml {{{'|'.join(MODELS)}}}|all|gate ...")
    model = args.pop(0)
    module, func = MODELS[model]
    handler = getattr(import_module(module), func)
    # These two read sys.argv themselves.
    if model in ("xt", "roles"):
        sys.argv = [f"ml {model}", *args]
        handler()
    else:
        handler(args)


if __name__ == "__main__":
    main()
