#!/usr/bin/env node
/**
 * Runs `python -m ml <args>` from data/ml with that folder's virtualenv when it exists.
 *   node scripts/ml.mjs all        (pnpm ml:all)
 *   node scripts/ml.mjs gate       (pnpm ml:gate)
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ML_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'ml');
const candidates = [
  join(ML_DIR, '.venv', 'Scripts', 'python.exe'),
  join(ML_DIR, '.venv', 'bin', 'python'),
];
const python = candidates.find((p) => existsSync(p)) ?? 'python';

const result = spawnSync(python, ['-m', 'ml', ...process.argv.slice(2)], {
  cwd: ML_DIR,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);
