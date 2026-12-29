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

/**
 * The one-competition database plus what the chat's data tools read: a short season of four
 * matches between teams 10 and 11, and players who make the ranking and name cases.
 */
export async function createAnalystDb(): Promise<string> {
  const path = await createSeededDb(1);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  const comp = q('9001_1');
  try {
    // [id, name, nickname, team, group, minutes, age, [metric, per90, percentile][]]
    const extra: [
      number,
      string,
      string | null,
      number,
      string,
      number,
      number,
      [string, number, number][],
    ][] = [
      // A midfielder who ranks higher among midfielders than any striker does among strikers.
      [
        8,
        'Midfield Man',
        null,
        11,
        'DM_CM',
        2700,
        27,
        [
          ['np_goals', 0.2, 99],
          ['xa', 0.3, 99],
        ],
      ],
      [9, 'Ashley Young', null, 11, 'FB', 1500, 30, [['xa', 0.05, 40]]],
      [10, 'Luke Young', null, 10, 'FB', 400, 22, []],
      [
        11,
        'Sergio Leonel Agüero del Castillo',
        'Sergio Agüero',
        11,
        'ST',
        1800,
        27,
        [
          ['np_goals', 0.5, 80],
          ['npxg', 0.5, 85],
          ['xa', 0.25, 90],
        ],
      ],
    ];
    for (const [id, name, nickname, team, group, minutes, age, metrics] of extra) {
      await conn.run(
        `INSERT INTO players (player_id, name, nickname) VALUES (${id}, ${q(name)}, ${nickname ? q(nickname) : 'NULL'})`,
      );
      await conn.run(
        `INSERT INTO player_season VALUES (${comp}, ${id}, ${team}, ${minutes}, 20, ${q(group)}, ${age}, NULL, NULL)`,
      );
      for (const [metric, per90, pct] of metrics)
        await conn.run(
          `INSERT INTO player_season_metric VALUES (${comp}, ${id}, ${q(metric)}, ${per90 * 20}, ${per90}, ${pct}, 40)`,
        );
    }

    await conn.run('UPDATE matches SET match_week = 1 WHERE match_id = 1');
    await conn.run(
      `INSERT INTO matches VALUES
       (2, ${comp}, '2015-09-12', 'Regular Season', 11, 10, 2, 2, NULL, 2),
       (3, ${comp}, '2016-01-16', 'Regular Season', 10, 11, 0, 1, NULL, 3),
       (4, ${comp}, '2016-04-02', 'Regular Season', 11, 10, 0, 3, NULL, 4)`,
    );
    // [match, team, opponent, gf, ga, xg for, xg against, points, expected points]
    const teamMatches = [
      [1, 10, 11, 1, 0, 0.9, 0.2, 3, 2.1],
      [1, 11, 10, 0, 1, 0.2, 0.9, 0, 0.5],
      [2, 10, 11, 2, 2, 1.4, 1.6, 1, 1.3],
      [2, 11, 10, 2, 2, 1.6, 1.4, 1, 1.4],
      [3, 10, 11, 0, 1, 1.1, 0.7, 0, 1.4],
      [3, 11, 10, 1, 0, 0.7, 1.1, 3, 1.3],
      [4, 10, 11, 3, 0, 1.8, 0.4, 3, 2.4],
      [4, 11, 10, 0, 3, 0.4, 1.8, 0, 0.3],
    ];
    for (const [match, team, opp, gf, ga, xgf, xga, pts, xpts] of teamMatches)
      await conn.run(
        `INSERT INTO team_match (match_id, team_id, opp_id, gf, ga, own_goals_for, own_goals_against, xg_for, xg_against, xpts, pts)
         VALUES (${match}, ${team}, ${opp}, ${gf}, ${ga}, 0, 0, ${xgf}, ${xga}, ${xpts}, ${pts})`,
      );
    const seasons = [
      {
        team: 10,
        pts: 7,
        gf: 6,
        ga: 3,
        xgf: 5.2,
        xga: 2.9,
        xpts: 7.2,
        ppda: 8.5,
        tilt: 0.62,
        r: 1,
      },
      {
        team: 11,
        pts: 4,
        gf: 3,
        ga: 6,
        xgf: 2.9,
        xga: 5.2,
        xpts: 3.5,
        ppda: 12.5,
        tilt: 0.38,
        r: 2,
      },
    ];
    for (const t of seasons)
      await conn.run(
        `INSERT INTO team_season (comp_season, team_id, matches, pts, gf, ga, own_goals_for, own_goals_against,
           xg_for, xg_against, xpts, ppda, field_tilt, directness, npxg_per_shot, high_turnovers, high_turnover_shots,
           league_rank_pts, league_rank_xg_for, league_rank_xg_against, league_rank_ppda, league_rank_xpts,
           league_rank_field_tilt, league_rank_directness, league_rank_npxg_per_shot, league_rank_high_turnovers)
         VALUES (${comp}, ${t.team}, 4, ${t.pts}, ${t.gf}, ${t.ga}, 0, 0, ${t.xgf}, ${t.xga}, ${t.xpts}, ${t.ppda},
           ${t.tilt}, 0.3, 0.11, 20, 4, ${t.r}, ${t.r}, ${t.r}, ${t.r}, ${t.r}, ${t.r}, ${t.r}, ${t.r}, ${t.r})`,
      );
    await conn.run(
      `INSERT INTO team_match_formation VALUES (1, 10, '442'), (2, 10, '442'), (3, 10, '4231')`,
    );
    await conn.run(
      `INSERT INTO position_strength VALUES (${comp}, 10, 'ST', 80, 3200), (${comp}, 10, 'FB', NULL, 400)`,
    );
    const setPieces = [
      [10, 'for', 12, 2, 1.5, 1],
      [10, 'against', 6, 1, 0.6, 1],
      [11, 'for', 6, 1, 0.6, 2],
      [11, 'against', 12, 2, 1.5, 2],
    ];
    for (const [team, side, shots, goals, xg, rank] of setPieces)
      await conn.run(
        `INSERT INTO team_set_piece (comp_season, team_id, side, origin, shots, goals, xg, rank_xg)
         VALUES (${comp}, ${team}, ${q(String(side))}, 'set_pieces', ${shots}, ${goals}, ${xg}, ${rank})`,
      );
    // Target plays every match but only scores in matches 1 and 3: match 2 has no metric row.
    for (const match of [1, 2, 3, 4])
      await conn.run(
        `INSERT INTO player_match (match_id, player_id, team_id, minutes, started, position_group)
         VALUES (${match}, 1, 10, 90, TRUE, 'ST')`,
      );
    for (const match of [1, 3])
      await conn.run(
        `INSERT INTO player_match_metric VALUES (${comp}, ${match}, 1, 'np_goals', 90, 1)`,
      );
    // The events behind match 1's shots, which the match stats page joins on.
    await conn.run(
      `INSERT INTO events (event_id, match_id, idx, period, minute, team_id, player_id, type, under_pressure, counterpress)
       SELECT event_id, match_id, row_number() OVER (), 1, minute, team_id, player_id, 'Shot', FALSE, FALSE
       FROM shots WHERE match_id = 1`,
    );
    await conn.run(
      `INSERT INTO action_value (event_id, match_id, player_id, team_id, vaep)
       SELECT event_id, match_id, player_id, team_id, xg / 2 FROM shots WHERE match_id = 1`,
    );
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}

/** Extra strikers in the speed database: enough, with Target and Twin, to clear the pool bar. */
export const SPEED_EXTRAS = 20;
/** Metres of every seeded run: 20 data units along a 120-unit, 105 m pitch. */
export const RUN_METRES = 17.5;

/**
 * The one-competition database with runs with the ball: Target is the quickest and Twin next, the
 * extra strikers follow, players 3 to 5 never carry, player 99 is Target's double who carries too
 * rarely and the keeper carries but is never ranked. Every player runs a touch slower in the second match.
 */
export async function createSpeedDb(): Promise<string> {
  const path = await createSeededDb(1);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  const comp = q('9001_1');
  try {
    await conn.run(
      `INSERT INTO matches VALUES (5, ${comp}, '2015-09-12', 'Regular Season', 11, 10, 0, 0, NULL, 2)`,
    );
    const vector = (values: Record<string, number>) =>
      `[${vec(ST_DIMS, values).join(',')}]::DOUBLE[]`;
    const extras = Array.from({ length: SPEED_EXTRAS }, (_, k) => 100 + k);
    for (const [k, id] of [...extras, 99].entries()) {
      await conn.run(`INSERT INTO players (player_id, name) VALUES (${id}, ${q(`Runner ${id}`)})`);
      await conn.run(
        `INSERT INTO player_season VALUES (${comp}, ${id}, 10, 1500, 20, 'ST', 25, NULL, NULL)`,
      );
      await conn.run(
        `INSERT INTO player_vector (comp_season, player_id, position_group, z)
         VALUES (${comp}, ${id}, 'ST', ${vector(id === 99 ? { np_goals: 2, np_shots: 1 } : { np_goals: (k % 5) - 2, xa: (k % 3) - 1 })})`,
      );
    }
    await conn.run("UPDATE player_vector SET zw = z WHERE position_group <> 'GK'");

    // [player, milliseconds a run takes, runs per match]
    const runners: [number, number, number][] = [
      [1, 2300, 15],
      [2, 2700, 15],
      ...extras.map((id, k): [number, number, number] => [id, 3000 + k * 200, 15]),
      [99, 2500, 5],
      [6, 2500, 15],
    ];
    const events: string[] = [];
    for (const match of [1, 5]) {
      let idx = 0;
      for (const [player, ms, count] of runners) {
        await conn.run(
          `INSERT INTO player_match (match_id, player_id, team_id, minutes, started, position_group)
           VALUES (${match}, ${player}, 10, 90, TRUE, ${player === 6 ? "'GK'" : "'ST'"})`,
        );
        for (let n = 0; n < count; n += 1) {
          const start = idx * 10_000;
          const end = start + ms + (match === 5 ? 100 : 0);
          const event = (i: number, t: number, type: string) =>
            `(gen_random_uuid(), ${match}, ${i}, 1, 1, 10, ${player}, '${type}', ${t}, 10, 40, 30, 40, FALSE, FALSE)`;
          events.push(event(idx * 2, start, 'Carry'), event(idx * 2 + 1, end, 'Pass'));
          idx += 1;
        }
      }
    }
    await conn.run(
      `INSERT INTO events (event_id, match_id, idx, period, minute, team_id, player_id, type, t_ms, x, y, end_x, end_y, under_pressure, counterpress)
       VALUES ${events.join(',')}`,
    );
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}
