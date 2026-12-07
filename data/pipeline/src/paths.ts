/**
 * Where the pipeline reads and writes. Everything lives under one data directory
 * (`DATA_DIR`, default `<repo>/data`) so a container can mount a single volume.
 *
 * Design position: a fixture build must NEVER overwrite a developer's real build, so
 * fixtures get their own raw cache and build directory. A real scope builds to
 * `data/build/scoutlens.duckdb` (the path docs/DATA_EXPANSION.md backs up).
 */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Scope } from '../config/scopes.ts';

export const PIPELINE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_ROOT = resolve(PIPELINE_ROOT, '..', '..');

/** Upstream of the StatsBomb Open Data JSON files; public, no credentials. */
export const STATSBOMB_BASE_URL =
  'https://raw.githubusercontent.com/statsbomb/open-data/master/data';

export interface ScopePaths {
  dataDir: string;
  /** Raw JSON cache for this source (gitignored). */
  rawDir: string;
  buildDir: string;
  parquetDir: string;
  manifestPath: string;
  duckdbPath: string;
  /** Human-review CSVs (gitignored). */
  reviewDir: string;
  /** Only for the fixture source: the committed synthetic files. */
  fixtureDir: string | null;
}

export function scopePaths(scope: Scope, dataDirOverride?: string): ScopePaths {
  const dataDir = resolve(dataDirOverride ?? process.env['DATA_DIR'] ?? join(REPO_ROOT, 'data'));
  const isFixture = scope.source === 'fixture';
  const sourceId = isFixture ? `fixture-${scope.fixtureVariant ?? 'a'}` : scope.source;
  const buildDir = isFixture ? join(dataDir, 'build', sourceId) : join(dataDir, 'build');
  return {
    dataDir,
    rawDir: join(dataDir, 'raw', sourceId),
    buildDir,
    parquetDir: join(buildDir, 'parquet'),
    manifestPath: join(buildDir, 'manifest.json'),
    duckdbPath: join(buildDir, 'scoutlens.duckdb'),
    reviewDir: join(dataDir, 'review'),
    fixtureDir: isFixture
      ? join(PIPELINE_ROOT, 'fixtures', `synthetic-${scope.fixtureVariant ?? 'a'}`)
      : null,
  };
}
