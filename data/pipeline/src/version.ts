/**
 * Versions that feed `data_version` (docs/ARCHITECTURE.md). Bump PIPELINE_VERSION whenever a
 * change to standardisation or the DuckDB build alters the data, so every API cache and
 * AI narration keyed on data_version invalidates by itself.
 */
export const PIPELINE_VERSION = '0.15.0';

/** Placeholder until the xG model is applied in the build (no models passed to the build). */
export const NO_MODEL_ID = 'none';
