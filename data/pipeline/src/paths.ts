/**
 * Where the pipeline reads and writes. Everything lives under one data directory
 * (`DATA_DIR`, default `<repo>/data`) so a container can mount a single volume.
 *
 * Design position: a fixture build must NEVER overwrite a developer's real build, so
 * fixtures get their own raw cache and build directory. A real scope builds to
 * `data/build/scoutlens.duckdb` (the path docs/DATA_EXPANSION.md backs up).
 */
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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

/** The frozen build (see config/frozen.ts) keeps everything it writes under `<data>/frozen`. */
export interface FrozenLayout {
  root: string;
  buildDir: string;
  parquetDir: string;
  manifestPath: string;
  duckdbPath: string;
  mlDir: string;
  exportsDir: string;
  reportsDir: string;
  /** Written last, so its presence means the build finished and passed its checks. */
  stampPath: string;
  /** How the frozen models score against the full-season ones, written after the build. */
  comparisonPath: string;
  /** Scratch space of `data:frozen:verify`. */
  checkDir: string;
}

export function frozenLayout(root: string): FrozenLayout {
  const top = resolve(root);
  const buildDir = join(top, 'build');
  const mlDir = join(top, 'ml');
  return {
    root: top,
    buildDir,
    parquetDir: join(buildDir, 'parquet'),
    manifestPath: join(buildDir, 'manifest.json'),
    duckdbPath: join(buildDir, 'scoutlens.duckdb'),
    mlDir,
    exportsDir: join(mlDir, 'exports'),
    reportsDir: join(mlDir, 'reports'),
    stampPath: join(top, 'frozen.json'),
    comparisonPath: join(top, 'comparison.json'),
    checkDir: join(top, 'check'),
  };
}

export function frozenPaths(dataDir?: string): FrozenLayout {
  return frozenLayout(
    join(dataDir ?? process.env['DATA_DIR'] ?? join(REPO_ROOT, 'data'), 'frozen'),
  );
}

/** The path with links resolved as far as it exists. */
function realPath(path: string): string {
  let head = resolve(path);
  const tail: string[] = [];
  while (!existsSync(head) && dirname(head) !== head) {
    tail.unshift(basename(head));
    head = dirname(head);
  }
  return join(realpathSync(head), ...tail);
}

/**
 * Throws unless `target` lies inside `frozenRoot`. Links are followed on the target, and the root is taken as the
 * real folder of that name, so a link cannot lead a delete or a write into the normal build.
 */
export function assertInsideFrozen(target: string, frozenRoot: string): string {
  const root = join(realPath(dirname(resolve(frozenRoot))), basename(resolve(frozenRoot)));
  const inside = relative(root, realPath(target));
  if (!inside || inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside))
    throw new Error(
      `refusing to delete or write ${target}: it is not inside ${frozenRoot}. Check DATA_DIR and remove any link under data/frozen.`,
    );
  return resolve(target);
}
