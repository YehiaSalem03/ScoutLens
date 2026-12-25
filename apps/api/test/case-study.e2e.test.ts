/** GET /case-study over invented rows: the seeded players, with one pick, one rate and one named player. */
import { DuckDBInstance } from '@duckdb/node-api';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CaseStudyResult } from '../src/case-study/case-study.schemas';
import { createSeededDb } from './seed-db';
import { createTestApp } from './test-app';

async function change(path: string, statements: string[]): Promise<void> {
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    for (const statement of statements) await conn.run(statement);
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
}

const correlation = { n: 3, r: 0.1, lo: -0.2, hi: null };
const json = (value: unknown): string => `'${JSON.stringify(value)}'`;

/** Added to the seeded match of 8 August: one more before the freeze, two after, one of another league. */
const match = (id: number, comp: string, date: string): string =>
  `(${id}, '${comp}', '${date}', 'Regular Season', 10, 11, 0, 0, NULL, NULL)`;

const RESULTS = [
  `INSERT INTO matches VALUES ${[
    match(2, '9001_1', '2015-12-30'),
    match(3, '9001_1', '2016-01-01'),
    match(4, '9001_1', '2016-05-17'),
    match(5, '9002_1', '2016-06-01'),
  ].join(',')}`,
  `INSERT INTO case_study VALUES ('case-0a1b2c3d', '2016-01-01', '9001_1', 5, 450, 450, 67,
    ${json([{ position_group: 'ST', eligible: 3, peers: 3, hits_among_peers: 1 }])},
    ${json({
      passes: false,
      beats_random: false,
      beats_goals_assists: true,
      beats_most_minutes: false,
      random_p: 0.5,
      hits_needed: 11,
      found: [1],
      missed: [],
      headline: 'no',
      ahead_not_proven: [],
    })},
    ${json({ ...correlation, no_shots: correlation })},
    ${json({
      pipeline_version: 'p',
      source_manifest_sha: 's',
      vaep_id: 'v',
      frozen_commit: 'c',
      frozen_data_version: 'd',
    })})`,
  `INSERT INTO case_study_pick VALUES
    ('combined', 'ST', 1, 1, 10, NULL, 2000, 700, FALSE, TRUE, 0.3, 90, TRUE, 0.1, 40, FALSE, 0.4, 80, TRUE, NULL),
    ('goals_assists', 'ST', 1, 2, 11, 4, 2000, 700, FALSE, TRUE, 0.2, 40, FALSE, 0.1, 40, FALSE, 0.2, 30, FALSE, NULL),
    ('scoutlens', 'ST', 1, 1, 10, 81.25, 2000, 700, FALSE, TRUE, 0.3, 90, TRUE, 0.1, 40, FALSE, 0.4, 80, TRUE, NULL),
    ('scoutlens', 'GK', 1, 6, 10, 70, 3000, 700, FALSE, FALSE, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0.2)`,
  `INSERT INTO case_study_rate VALUES
    ('top_3', 'vaep', 'scoutlens', 1, 1, 1, 0, 1, 0.5, NULL, NULL, NULL, NULL, NULL, NULL),
    ('main', 'vaep_danger_stopped', 'scoutlens', 1, 1, 1, 0, 1, 0.5, 0, 0, 1, 0, 0, 1),
    ('main', 'vaep', 'combined', 1, 1, 1, 0, 1, 0.5, NULL, NULL, NULL, NULL, NULL, NULL),
    ('main', 'vaep', 'random', 1, 0.33, 0.33, 0, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
    ('main', 'vaep', 'scoutlens', 1, 1, 1, 0, 1, 0.5, 1, 0, 1, 1, 0, 1)`,
  `INSERT INTO case_study_player VALUES ('vardy', 1, 'ST', 10, 2000, 1, 3, 81.25, TRUE, TRUE,
    'found_held_up', 'weighted_cosine',
    ${json([{ metric_id: 'np_goals', value: 0.4, percentile: 90 }])},
    ${json(['most_minutes'])},
    ${json([
      {
        player_id: 3,
        team_id: 20,
        minutes: 1000,
        score: 0.894,
        shared_strengths: [{ metric_id: 'np_goals', z_target: 2, z_other: 2 }],
        biggest_difference: { metric_id: 'npxg', z_target: 0, z_other: 1, higher: 'other' },
      },
    ])},
    ${json({
      minutes: 700,
      vaep90: 0.3,
      percentile: 90,
      hit: true,
      barely_played: false,
      goals: 4,
      assists: 1,
      key_metrics: [{ metric_id: 'np_goals', value: null }],
    })})`,
];

const open: INestApplication[] = [];
async function answer(path: string): Promise<CaseStudyResult> {
  const app = await createTestApp({ DUCKDB_PATH: path });
  open.push(app);
  const res = await request(app.getHttpServer()).get('/case-study').expect(200);
  return res.body as CaseStudyResult;
}

let loaded: string;
beforeAll(async () => {
  loaded = await createSeededDb(2);
  await change(loaded, RESULTS);
});
afterAll(async () => {
  await Promise.all(open.map((app) => app.close()));
});

describe('GET /case-study', () => {
  it('answers with the loaded results, adding names and metric labels', async () => {
    const { available, reason, study } = await answer(loaded);
    expect([available, reason]).toEqual([true, null]);
    expect(study).toMatchObject({
      case_study_id: 'case-0a1b2c3d',
      freeze_date: '2016-01-01',
      matches: { before: 2, after: 2, first_date: '2015-08-08', last_date: '2016-05-17' },
      verdict: { headline: 'no', found: [1] },
      whole_ranking: { n: 3, no_shots: { n: 3 } },
      scored_against: { frozen_commit: 'c' },
    });
    // Listed by rule, then position group; names are the nickname where there is one.
    expect(study?.picks.map((p) => [p.rule, p.position_group, p.player_name, p.team_name])).toEqual(
      [
        ['scoutlens', 'GK', 'Keeper', 'Team 10'],
        ['scoutlens', 'ST', 'Target', 'Team 10'],
        ['goals_assists', 'ST', 'Twin Twain', 'Team 11'],
        ['combined', 'ST', 'Target', 'Team 10'],
      ],
    );
    expect(study?.rates.map((r) => [r.check, r.view, r.rule])).toEqual([
      ['main', 'vaep', 'scoutlens'],
      ['main', 'vaep', 'random'],
      ['main', 'vaep', 'combined'],
      ['main', 'vaep_danger_stopped', 'scoutlens'],
      ['top_3', 'vaep', 'scoutlens'],
    ]);
    // The combined list ranks on no value of its own.
    expect(study?.picks.at(-1)).toMatchObject({
      score: null,
      percentile_danger: 80,
      hit_danger: true,
    });
    expect(study?.players[0]).toMatchObject({
      key: 'vardy',
      player_name: 'Target',
      team_name: 'Team 10',
      key_metrics: [{ metric_id: 'np_goals', label: expect.stringMatching(/goals/i), value: 0.4 }],
      also_picked_by: ['most_minutes'],
      similar: [
        {
          player_name: 'Cousin',
          team_name: null,
          shared_strengths: [{ metric_id: 'np_goals', label: expect.any(String) }],
          biggest_difference: { metric_id: 'npxg', higher: 'other' },
        },
      ],
      // The seeded figures are from before the view with danger stopped.
      after: {
        goals: 4,
        percentile_danger: null,
        hit_danger: null,
        key_metrics: [{ metric_id: 'np_goals', value: null }],
      },
    });
  });

  it('says why there are none: empty tables, or a database from before them', async () => {
    const empty = await answer(await createSeededDb(1));
    expect(empty).toMatchObject({ available: false, study: null });
    expect(empty.reason).toMatch(/pnpm data:case-study/);

    const old = await createSeededDb(1);
    await change(
      old,
      ['case_study', 'case_study_pick', 'case_study_rate', 'case_study_player'].map(
        (table) => `DROP TABLE ${table}`,
      ),
    );
    const before = await answer(old);
    expect(before).toMatchObject({ available: false, study: null });
    expect(before.reason).toMatch(/pnpm data:build/);
  });
});
