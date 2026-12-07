# ADR 0005: Own xG model, exported two ways, run only in the pipeline

Status: accepted (2026-12-07). Decisions D8, D10.

## Context
StatsBomb supplies `statsbomb_xg`, but the project must show a model we trained and
evaluated. Every shot carries a freeze frame, so 360 data is not needed for the features.

## Decision
Train in Python (`data/ml`): logistic regression exported to `coefficients.json` (a TS
evaluator of about 40 lines) and XGBoost exported to ONNX run by `onnxruntime-node` in the
**pipeline only**. The `xg` column ships whichever model wins on held-out log loss; both are
reported with log loss, Brier and calibration against `statsbomb_xg`. Split by match.

## Consequences
- The API image never loads a model; xG is precomputed into DuckDB, so ONNX's native
  binary costs nothing at runtime.
- A parity test (Node versus Python, max absolute difference under 1e-5 on 500 synthetic
  shots) proves each export.
- XGBoost ONNX export needs XGBoost 1.5.2 or older, or 1.7.4 or newer.
