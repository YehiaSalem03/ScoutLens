/**
 * Roles: assign each player-season to the nearest exported centroid, and export the vectors
 * the roles are fitted from.
 *
 * Design position: clustering happens offline in Python (data/ml/ml/roles); the pipeline only
 * applies the committed centroids, so a build is deterministic and the API reads precomputed
 * role_id / role_label (it never clusters). Assignment is by Euclidean distance in z-space,
 * the same space k-means minimised, with ties going to the lower role id. A group is skipped
 * (and logged) when its dimensions differ from the export's, e.g. a build with no xG model has
 * fewer vector dimensions than the fit: assigning by position in the list would silently
 * compare different metrics. role_id is 1-based within a position group; the pair
 * (position_group, role_id) identifies a role.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import {
  keyMetricIds,
  POSITION_GROUPS,
  vectorMetricIds,
} from '../../../../packages/shared/src/metrics-catalog.ts';
import type { PositionGroupId } from '../../../../packages/shared/src/metrics-catalog.ts';
import { rows, sqlString } from '../build/duck.ts';
import { REPO_ROOT } from '../paths.ts';

export const ROLES_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'roles');

export interface RoleGroupExport {
  dims: string[];
  k: number;
  labels: string[];
  centroids: number[][];
}

export interface RolesExport {
  roles_id: string;
  groups: Partial<Record<PositionGroupId, RoleGroupExport>>;
}

/** The exported roles, or undefined when none have been fitted yet (roles then stay NULL). */
export async function loadRoles(dir: string = ROLES_EXPORT_DIR): Promise<RolesExport | undefined> {
  try {
    return JSON.parse(await readFile(join(dir, 'roles.json'), 'utf8')) as RolesExport;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Index of the nearest centroid (lowest index on a tie), or -1 when the vector's width differs. */
export function nearestCentroid(
  z: readonly number[],
  centroids: readonly (readonly number[])[],
): number {
  let best = -1;
  let bestDist = Infinity;
  centroids.forEach((c, i) => {
    if (c.length !== z.length) return;
    let d = 0;
    for (let j = 0; j < z.length; j += 1) d += ((z[j] as number) - (c[j] as number)) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

export interface ApplyRolesResult {
  assigned: number;
  skippedGroups: string[];
}

export async function applyRoles(
  conn: DuckDBConnection,
  roles: RolesExport,
  available: { xg: boolean; xt: boolean },
  log: (line: string) => void = () => {},
): Promise<ApplyRolesResult> {
  await conn.run('UPDATE player_season SET role_id = NULL, role_label = NULL');
  const skippedGroups: string[] = [];
  const assignments: string[] = [];
  for (const group of POSITION_GROUPS) {
    const spec = roles.groups[group];
    if (!spec) continue;
    const dims = vectorMetricIds(group, available);
    if (dims.length !== spec.dims.length || dims.some((d, i) => d !== spec.dims[i])) {
      skippedGroups.push(group);
      log(
        `roles: skipped ${group}: vector dimensions differ from the fit (${spec.dims.length} fitted, ${dims.length} built)`,
      );
      continue;
    }
    const vectors = await rows<{ comp_season: string; player_id: number; z: number[] }>(
      conn,
      `SELECT comp_season, player_id::INTEGER AS player_id, z FROM player_vector WHERE position_group = ${sqlString(group)}`,
    );
    for (const v of vectors) {
      const i = nearestCentroid(v.z, spec.centroids);
      if (i < 0) continue;
      assignments.push(
        `(${sqlString(v.comp_season)}, ${v.player_id}, ${i + 1}, ${sqlString(spec.labels[i] ?? `${group} role ${i + 1}`)})`,
      );
    }
  }
  if (assignments.length > 0) {
    await conn.run(
      `CREATE TEMP TABLE _role_assign (comp_season TEXT, player_id INT, role_id INT, role_label TEXT)`,
    );
    await conn.run(`INSERT INTO _role_assign VALUES ${assignments.join(',')}`);
    await conn.run(
      `UPDATE player_season SET role_id = a.role_id, role_label = a.role_label
       FROM _role_assign a WHERE player_season.comp_season = a.comp_season AND player_season.player_id = a.player_id`,
    );
    await conn.run('DROP TABLE _role_assign');
  }
  return { assigned: assignments.length, skippedGroups };
}

/**
 * Writes what data/ml/ml/roles reads: one row per player-season vector with the player's name
 * and minutes (for the human-review table) and the dimension names per group (plus which are key metrics). Written under
 * the gitignored build directory; nothing here is committed.
 */
export async function exportVectors(
  conn: DuckDBConnection,
  dir: string,
  available: { xg: boolean; xt: boolean },
): Promise<number> {
  await mkdir(dir, { recursive: true });
  const target = join(dir, 'player_vectors.parquet');
  await conn.run(
    `COPY (
       SELECT v.comp_season, v.player_id, p.name, v.position_group,
              (SELECT sum(ps.minutes) FROM player_season ps
                WHERE ps.comp_season = v.comp_season AND ps.player_id = v.player_id) AS minutes,
              v.z
       FROM player_vector v JOIN players p ON p.player_id = v.player_id
       ORDER BY v.position_group, v.comp_season, v.player_id
     ) TO ${sqlString(target)} (FORMAT parquet)`,
  );
  const dims = Object.fromEntries(POSITION_GROUPS.map((g) => [g, vectorMetricIds(g, available)]));
  await writeFile(join(dir, 'vector_dims.json'), JSON.stringify(dims, null, 2) + '\n', 'utf8');
  // Which of those dimensions the Similar page weights up, so the retrieval benchmark scores the shipped variant.
  const keys = Object.fromEntries(
    POSITION_GROUPS.map((g) => [g, keyMetricIds(g).filter((id) => dims[g]?.includes(id))]),
  );
  await writeFile(join(dir, 'vector_key_dims.json'), JSON.stringify(keys, null, 2) + '\n', 'utf8');
  const [n] = await rows<{ n: string }>(conn, 'SELECT count(*)::VARCHAR AS n FROM player_vector');
  return Number(n?.n ?? 0);
}

/** Content id for `meta.roles_id` when the export carries none (it always does; kept defensive). */
export function rolesIdOf(roles: RolesExport | undefined): string {
  if (!roles) return 'none';
  return (
    roles.roles_id ||
    `roles-${createHash('sha256').update(JSON.stringify(roles)).digest('hex').slice(0, 8)}`
  );
}
