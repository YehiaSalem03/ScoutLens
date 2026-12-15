/**
 * The e2e suite runs against a real DuckDB built from the synthetic fixture (never real data).
 * Building it here (about a second) keeps `pnpm test:e2e` self-contained on a fresh checkout.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, FIXTURE_DB } from './paths';

export default function setup(): void {
  // A build older than the schema is stale: rebuild it so a schema change never needs a manual step.
  const schema = resolve(REPO_ROOT, 'data/pipeline/sql/schema.sql');
  if (existsSync(FIXTURE_DB) && statSync(FIXTURE_DB).mtimeMs > statSync(schema).mtimeMs) return;
  const result = spawnSync(
    process.execPath,
    ['data/pipeline/src/cli.ts', 'build', '--scope=fixture'],
    { cwd: resolve(REPO_ROOT), stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('fixture database build failed');
}
