import { join, resolve } from 'node:path';
import type { Env } from '../config/env';

/**
 * Mirrors the pipeline's scopePaths (data/pipeline/src/paths.ts): a real scope builds to
 * `<DATA_DIR>/build/scoutlens.duckdb`, a fixture to `<DATA_DIR>/build/fixture-<a|b>/`.
 * Duplicated, not imported, because the API image never carries pipeline code; the e2e
 * suite opens a real fixture build, so a drift between the two fails a test.
 */
export function resolveDuckDbPath(env: Env): string {
  if (env.DUCKDB_PATH) return resolve(env.DUCKDB_PATH);
  const build = join(resolve(env.DATA_DIR), 'build');
  return env.DATA_SCOPE === 'fixture'
    ? join(build, `fixture-${env.FIXTURE_VARIANT}`, 'scoutlens.duckdb')
    : join(build, 'scoutlens.duckdb');
}
