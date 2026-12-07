import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DATA_DIR = join(REPO_ROOT, 'data');
export const FIXTURE_DB = join(DATA_DIR, 'build', 'fixture-a', 'scoutlens.duckdb');
