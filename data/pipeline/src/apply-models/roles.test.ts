import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { keyMetricIds, vectorMetricIds } from '../../../../packages/shared/src/metrics-catalog.ts';
import { rows } from '../build/duck.ts';
import { newDb } from '../transforms/player/test-support.ts';
import { applyRoles, exportVectors, loadRoles, nearestCentroid, rolesIdOf } from './roles.ts';
import type { RolesExport } from './roles.ts';

const NONE = { xg: false, xt: false };
const temp: string[] = [];
afterEach(async () => {
  for (const d of temp.splice(0)) await rm(d, { recursive: true, force: true });
});

describe('nearestCentroid', () => {
  const c = [
    [0, 0],
    [10, 0],
    [0, 10],
  ];
  it('picks the closest centroid', () => {
    expect(nearestCentroid([9, 1], c)).toBe(1);
    expect(nearestCentroid([1, 8], c)).toBe(2);
  });
  it('breaks a tie toward the lower index', () => {
    expect(nearestCentroid([5, 0], c)).toBe(0);
  });
  it('refuses a vector of the wrong width', () => {
    expect(nearestCentroid([1, 2, 3], c)).toBe(-1);
  });
});

describe('applyRoles', () => {
  const stDims = vectorMetricIds('ST', NONE);
  const spec = (dims: string[]): RolesExport => ({
    roles_id: 'roles-test',
    groups: {
      ST: {
        dims,
        k: 2,
        labels: ['Poacher', 'Creator'],
        centroids: [dims.map(() => 2), dims.map(() => -2)],
      },
    },
  });

  async function seed() {
    const duck = await newDb();
    await duck.conn.run(
      `INSERT INTO players (player_id, name) VALUES (1,'High'),(2,'Low'),(3,'Other')`,
    );
    await duck.conn
      .run(`INSERT INTO player_season (comp_season, player_id, team_id, minutes, matches, position_group) VALUES
      ('c', 1, 10, 1000, 10, 'ST'), ('c', 1, 11, 100, 2, 'ST'), ('c', 2, 10, 1000, 10, 'ST'), ('c', 3, 10, 1000, 10, 'CB')`);
    const wide = (v: number) => `[${stDims.map(() => v).join(',')}]`;
    await duck.conn.run(
      `INSERT INTO player_vector (comp_season, player_id, position_group, z) VALUES ('c', 1, 'ST', ${wide(1.5)}), ('c', 2, 'ST', ${wide(-1.5)})`,
    );
    return duck;
  }

  it('assigns the nearest centroid to every row of the player-season and leaves other groups NULL', async () => {
    const duck = await seed();
    try {
      const res = await applyRoles(duck.conn, spec(stDims), NONE);
      expect(res).toEqual({ assigned: 2, skippedGroups: [] });
      const out = await rows<{
        player_id: number;
        team_id: number;
        role_id: number | null;
        role_label: string | null;
      }>(
        duck.conn,
        'SELECT player_id::INTEGER AS player_id, team_id::INTEGER AS team_id, role_id::INTEGER AS role_id, role_label FROM player_season ORDER BY player_id, team_id',
      );
      expect(out).toEqual([
        { player_id: 1, team_id: 10, role_id: 1, role_label: 'Poacher' },
        { player_id: 1, team_id: 11, role_id: 1, role_label: 'Poacher' },
        { player_id: 2, team_id: 10, role_id: 2, role_label: 'Creator' },
        { player_id: 3, team_id: 10, role_id: null, role_label: null },
      ]);
    } finally {
      duck.close();
    }
  });

  it('skips a group whose dimensions differ from the fit, and says so', async () => {
    const duck = await seed();
    const lines: string[] = [];
    try {
      const res = await applyRoles(duck.conn, spec([...stDims, 'extra']), NONE, (l) =>
        lines.push(l),
      );
      expect(res).toEqual({ assigned: 0, skippedGroups: ['ST'] });
      expect(lines[0]).toMatch(/skipped ST/);
      const [n] = await rows<{ n: string }>(
        duck.conn,
        'SELECT count(role_id)::VARCHAR AS n FROM player_season',
      );
      expect(n?.n).toBe('0');
    } finally {
      duck.close();
    }
  });
});

describe('exportVectors', () => {
  it('writes the Parquet and the per-group dimension names Python reads', async () => {
    const duck = await newDb();
    const dir = await mkdtemp(join(tmpdir(), 'roles-'));
    temp.push(dir);
    try {
      await duck.conn.run(`INSERT INTO players (player_id, name) VALUES (1, 'Ana')`);
      await duck.conn.run(
        `INSERT INTO player_season (comp_season, player_id, team_id, minutes, matches, position_group) VALUES ('c', 1, 10, 1000, 10, 'ST')`,
      );
      await duck.conn.run(
        `INSERT INTO player_vector (comp_season, player_id, position_group, z) VALUES ('c', 1, 'ST', [1.0, 2.0])`,
      );
      expect(await exportVectors(duck.conn, dir, NONE)).toBe(1);
      const back = await rows<{ name: string; minutes: number; z: number[] }>(
        duck.conn,
        `SELECT name, minutes, z FROM read_parquet('${join(dir, 'player_vectors.parquet')}')`,
      );
      expect(back).toEqual([{ name: 'Ana', minutes: 1000, z: [1, 2] }]);
      const dims = JSON.parse(await readFile(join(dir, 'vector_dims.json'), 'utf8')) as Record<
        string,
        string[]
      >;
      expect(dims.ST).toEqual(vectorMetricIds('ST', NONE));
      expect(Object.keys(dims)).toEqual(['GK', 'CB', 'FB', 'DM_CM', 'AM_W', 'ST']);
      const keys = JSON.parse(await readFile(join(dir, 'vector_key_dims.json'), 'utf8')) as Record<
        string,
        string[]
      >;
      expect(keys.ST).toEqual(keyMetricIds('ST').filter((id) => dims.ST?.includes(id)));
    } finally {
      duck.close();
    }
  });
});

describe('loadRoles / rolesIdOf', () => {
  it('returns undefined when nothing is exported and none as the id', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'roles-'));
    temp.push(dir);
    expect(await loadRoles(dir)).toBeUndefined();
    expect(rolesIdOf(undefined)).toBe('none');
    expect(rolesIdOf({ roles_id: 'roles-abc', groups: {} })).toBe('roles-abc');
  });
});
