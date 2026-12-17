/**
 * Noise-whitened similarity: the per-group matrix (data/ml/exports/similarity/whitening.json) that turns each
 * player's z vector into the vector the Similar page takes the cosine of.
 *
 * Design position: the matrix is fitted offline (python -m ml similarity export) from how much a player's own
 * half-seasons differ, so dimensions that are noise for the same player count less. The pipeline only multiplies
 * (zw = W z) and stores the result next to z in player_vector, so the API still never fits or learns anything and
 * `data:build` needs no Python. The multiply is pinned to Python's by a parity fixture of synthetic vectors. A group
 * whose dimensions differ from the fit keeps zw NULL (the API then falls back to the weighted cosine of z), the same
 * rule roles use, because positions in a list must never be compared across different metrics.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import {
  POSITION_GROUPS,
  vectorMetricIds,
} from '../../../../packages/shared/src/metrics-catalog.ts';
import type { PositionGroupId } from '../../../../packages/shared/src/metrics-catalog.ts';
import { rows, sqlString } from '../build/duck.ts';
import { REPO_ROOT } from '../paths.ts';

export const SIMILARITY_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'similarity');

export interface WhiteningGroup {
  dims: string[];
  n_players: number;
  /** Row-major d x d; symmetric (the inverse square root of the noise covariance). */
  w: number[][];
}

export interface SimilarityExport {
  similarity_id: string;
  scope: string;
  kind: string;
  groups: Partial<Record<PositionGroupId, WhiteningGroup>>;
}

/** The exported whitening, or undefined when the baseline ships (no whitening.json). */
export async function loadSimilarity(
  dir: string = SIMILARITY_EXPORT_DIR,
): Promise<SimilarityExport | undefined> {
  try {
    return JSON.parse(await readFile(join(dir, 'whitening.json'), 'utf8')) as SimilarityExport;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** W z for a square W (the same product as numpy's `z @ W.T`). */
export function whiten(z: readonly number[], w: readonly (readonly number[])[]): number[] {
  return w.map((row) => {
    let sum = 0;
    for (let j = 0; j < z.length; j += 1) sum += (row[j] as number) * (z[j] as number);
    return sum;
  });
}

export const similarityIdOf = (s: SimilarityExport | undefined): string =>
  s?.similarity_id ?? 'none';

export interface ApplySimilarityResult {
  whitened: number;
  skippedGroups: string[];
}

export async function applySimilarity(
  conn: DuckDBConnection,
  sim: SimilarityExport,
  available: { xg: boolean; xt: boolean },
  log: (line: string) => void = () => {},
): Promise<ApplySimilarityResult> {
  await conn.run('UPDATE player_vector SET zw = NULL');
  const skippedGroups: string[] = [];
  const updates: string[] = [];
  for (const group of POSITION_GROUPS) {
    const spec = sim.groups[group];
    if (!spec) continue;
    const dims = vectorMetricIds(group, available);
    if (dims.length !== spec.dims.length || dims.some((d, i) => d !== spec.dims[i])) {
      skippedGroups.push(group);
      log(
        `similarity: skipped ${group}: vector dimensions differ from the fit (${spec.dims.length} fitted, ${dims.length} built)`,
      );
      continue;
    }
    const vectors = await rows<{ comp_season: string; player_id: number; z: number[] }>(
      conn,
      `SELECT comp_season, player_id::INTEGER AS player_id, z FROM player_vector WHERE position_group = ${sqlString(group)}`,
    );
    for (const v of vectors) {
      if (v.z.length !== dims.length) continue;
      updates.push(
        `(${sqlString(v.comp_season)}, ${v.player_id}, [${whiten(v.z, spec.w).join(',')}]::DOUBLE[])`,
      );
    }
  }
  if (updates.length > 0) {
    await conn.run(
      `CREATE TEMP TABLE _similarity_w (comp_season TEXT, player_id INT, zw DOUBLE[])`,
    );
    await conn.run(`INSERT INTO _similarity_w VALUES ${updates.join(',')}`);
    await conn.run(
      `UPDATE player_vector SET zw = a.zw FROM _similarity_w a
       WHERE player_vector.comp_season = a.comp_season AND player_vector.player_id = a.player_id`,
    );
    await conn.run('DROP TABLE _similarity_w');
  }
  return { whitened: updates.length, skippedGroups };
}
