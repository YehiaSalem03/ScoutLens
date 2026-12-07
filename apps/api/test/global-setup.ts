/**
 * The e2e suite runs against a real DuckDB built from the synthetic fixture (never real data).
 * Building it here (about a second) keeps `pnpm test:e2e` self-contained on a fresh checkout.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT, FIXTURE_DB } from './paths';

export default function setup(): void {
  if (existsSync(FIXTURE_DB)) return;
  const result = spawnSync(
    process.execPath,
    ['data/pipeline/src/cli.ts', 'build', '--scope=fixture'],
    { cwd: resolve(REPO_ROOT), stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('fixture database build failed');
}
