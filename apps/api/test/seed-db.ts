/**
 * A small hand-built DuckDB for the similarity, compare and roles e2e tests.
 *
 * Why not the synthetic fixture: its players never reach the 900-minute bar, so it has no
 * z-vectors or percentiles at all, and fixture A has a single competition. These tests need
 * two competitions and vectors whose cosines can be checked with a pencil, so the real schema
 * (data/pipeline/sql/schema.sql) is created in a temp file and filled with invented rows.
 */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DuckDBInstance } from '@duckdb/node-api';
import { vectorMetricIds } from '@scoutlens/shared';
import { REPO_ROOT } from './paths';

export const ST_DIMS = vectorMetricIds('ST', { xg: true, xt: true });
export const GK_DIMS = vectorMetricIds('GK', { xg: true, xt: true });

/** A vector of zeros with the named dimensions set. */
export function vec(dims: readonly string[], values: Record<string, number>): number[] {
  return dims.map((d) => values[d] ?? 0);
}

interface Seed {
  id: number;
  name: string;
  /** The known name when it differs from the legal one. */
  nickname?: string;
  comp: string;
  team: number;
  group: 'ST' | 'GK';
  minutes: number;
  age: number | null;
  role: [number, string] | null;
  z: number[] | null;
  /** [metric_id, per90, percentile] */
  metrics: [string, number, number][];
}

const ST_METRICS = (p: number, goals = 0.4): [string, number, number][] => [
  ['np_goals', goals, p],
  ['np_shots', 3, p],
  ['npxg', 0.35, p],
  ['xa', 0.1, p],
  ['key_passes', 1.1, p],
];

export const SEEDS: Seed[] = [
  {
    id: 1,
    name: 'Target',
    comp: '9001_1',
    team: 10,
    group: 'ST',
    minutes: 2000,
    age: 24,
    role: [1, 'Poacher'],
    z: vec(ST_DIMS, { np_goals: 2, np_shots: 1 }),
    metrics: ST_METRICS(90),
  },
  {
    id: 2,
    name: 'Twin',
    nickname: 'Twin Twain',
    comp: '9001_1',
    team: 11,
    group: 'ST',
    minutes: 2500,
    age: 30,
    role: [1, 'Poacher'],
    z: vec(ST_DIMS, { np_goals: 4, np_shots: 2 }),
    metrics: ST_METRICS(70, 0.6),
  },
  {
    id: 3,
    name: 'Cousin',
    comp: '9002_1',
    team: 20,
    group: 'ST',
    minutes: 1000,
    age: 22,
    role: [2, 'Creator'],
    z: vec(ST_DIMS, { np_goals: 2, npxg: 1 }),
    metrics: ST_METRICS(60),
  },
  {
    id: 4,
    name: 'Opposite',
    comp: '9002_1',
    team: 20,
    group: 'ST',
    minutes: 3000,
    age: null,
    role: [2, 'Creator'],
    z: vec(ST_DIMS, { np_goals: -2, np_shots: -1 }),
    metrics: ST_METRICS(10),
  },
  {
    id: 5,
    name: 'Orthogonal',
    comp: '9001_1',
    team: 10,
    group: 'ST',
    minutes: 1200,
    age: 19,
    role: [1, 'Poacher'],
    z: vec(ST_DIMS, { pressures: 3 }),
    metrics: ST_METRICS(40),
  },
  {
    id: 6,
    name: 'Keeper',
    comp: '9001_1',
    team: 10,
    group: 'GK',
    minutes: 3000,
    age: 28,
    role: null,
    z: vec(GK_DIMS, { gk_actions: 1, progressive_passes: 1 }),
    metrics: [],
  },
  // Under the minutes bar: a player_season but no vector and no per-90 rows.
  {
    id: 7,
    name: 'Fringe',
    comp: '9001_1',
    team: 10,
    group: 'ST',
    minutes: 90,
    age: 21,
    role: null,
    z: null,
    metrics: [],
  },
];

function statements(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

const q = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** Builds the database and returns its path. `comps` = 2 gives both competitions, 1 keeps only 9001_1. */
export async function createSeededDb(comps: 1 | 2 = 2): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'scoutlens-seed-'));
  const path = join(dir, 'scoutlens.duckdb');
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    const schema = readFileSync(join(REPO_ROOT, 'data', 'pipeline', 'sql', 'schema.sql'), 'utf8');
    for (const s of statements(schema)) await conn.run(s);
    const seeds = SEEDS.filter((s) => comps === 2 || s.comp === '9001_1');
    const compList = comps === 2 ? ['9001_1', '9002_1'] : ['9001_1'];

    await conn.run(
      `INSERT INTO meta VALUES ('seeded-1', '2026-01-01 00:00:00', 'test', 'xg-test', 'xt-test', 'sha', '[]', 'roles-test')`,
    );
    for (const c of compList) {
      const n = c === '9001_1' ? 1 : 2;
      await conn.run(
        `INSERT INTO competitions VALUES (${q(c)}, 900${n}, 1, ${q(`League ${n === 1 ? 'A' : 'B'}`)}, '2015/2016', 'league', 380, 380)`,
      );
    }
    const teams = [...new Set(seeds.map((s) => `${s.team}|${s.comp}`))];
    for (const t of teams) {
      const [team, comp] = t.split('|');
      await conn.run(
        `INSERT INTO teams VALUES (${team}, ${q(comp as string)}, ${q(`Team ${team}`)})`,
      );
    }
    for (const s of seeds) {
      await conn.run(
        `INSERT INTO players (player_id, name, nickname) VALUES (${s.id}, ${q(s.name)}, ${s.nickname ? q(s.nickname) : 'NULL'})`,
      );
      await conn.run(
        `INSERT INTO player_season VALUES (${q(s.comp)}, ${s.id}, ${s.team}, ${s.minutes}, 20, ${q(s.group)}, ${s.age ?? 'NULL'}, ${s.role ? s.role[0] : 'NULL'}, ${s.role ? q(s.role[1]) : 'NULL'})`,
      );
      if (s.z)
        await conn.run(
          `INSERT INTO player_vector (comp_season, player_id, position_group, z) VALUES (${q(s.comp)}, ${s.id}, ${q(s.group)}, [${s.z.join(',')}]::DOUBLE[])`,
        );
      for (const [metric, per90, pct] of s.metrics) {
        await conn.run(
          `INSERT INTO player_season_metric VALUES (${q(s.comp)}, ${s.id}, ${q(metric)}, ${per90 * 20}, ${per90}, ${pct}, 40)`,
        );
      }
    }
    // Shots for the compare shot maps: Target has three (one truncated by nothing here), Twin one, Cousin none.
    await conn.run(
      `INSERT INTO matches VALUES (1, '9001_1', '2015-08-08', 'Regular Season', 10, 11, 1, 0, NULL, NULL)`,
    );
    const shot = (n: number, player: number, team: number, xg: number, goal: boolean) =>
      `('00000000-0000-0000-0000-${String(n).padStart(12, '0')}', 1, ${team}, ${player}, 108, 40, ${n * 10}, 'Right Foot', 'Normal', 'Open Play', NULL, FALSE, FALSE, NULL, NULL, NULL, FALSE, ${goal ? "'Goal'" : "'Saved'"}, ${goal}, ${xg}, ${xg}, NULL, NULL, NULL, FALSE, FALSE, FALSE, NULL, NULL, NULL)`;
    await conn.run(
      `INSERT INTO shots VALUES ${[shot(1, 1, 10, 0.1, false), shot(2, 1, 10, 0.5, true), shot(3, 1, 10, 0.3, false), shot(4, 2, 11, 0.2, false)].join(',')}`,
    );
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}
