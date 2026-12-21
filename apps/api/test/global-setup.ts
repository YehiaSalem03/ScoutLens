/**
 * The e2e suite runs against a real DuckDB built from the synthetic fixture (never real data).
 * Building it here (about a second) keeps `pnpm test:e2e` self-contained on a fresh checkout.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, FIXTURE_DB } from './paths';

/**
 * The files a build depends on beyond the fixture itself. A build older than any of them is stale:
 * the schema, the pipeline version (bumped on every data change) and the metric catalog, which
 * decides which metrics the build computes.
 */
const BUILD_INPUTS = [
  'data/pipeline/sql/schema.sql',
  'data/pipeline/src/version.ts',
  'packages/shared/src/metrics-catalog.ts',
];

export default function setup(): void {
  if (existsSync(FIXTURE_DB)) {
    const built = statSync(FIXTURE_DB).mtimeMs;
    const stale = BUILD_INPUTS.some((f) => statSync(resolve(REPO_ROOT, f)).mtimeMs > built);
    if (!stale) return;
  }
  const result = spawnSync(
    process.execPath,
    ['data/pipeline/src/cli.ts', 'build', '--scope=fixture'],
    { cwd: resolve(REPO_ROOT), stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('fixture database build failed');
}
