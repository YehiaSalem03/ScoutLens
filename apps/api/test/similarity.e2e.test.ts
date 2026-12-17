import type { INestApplication } from '@nestjs/common';
import { DuckDBInstance } from '@duckdb/node-api';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb, ST_DIMS } from './seed-db';
import { createTestApp } from './test-app';
import { DATA_DIR } from './paths';

interface Row {
  player_id: number;
  name: string;
  comp_season: string;
  score: number;
  role_label: string | null;
  shared_strengths: { metric_id: string; z_target: number; z_other: number }[];
  biggest_difference: { metric_id: string; higher: string } | null;
}
interface Similar {
  available: boolean;
  method: string;
  reason: string | null;
  position_group: string | null;
  pool_size: number;
  results: Row[];
  caveats: string[];
  filters: {
    other_comps_only: {
      requested: boolean;
      available: boolean;
      applied: boolean;
      reason: string | null;
    };
  };
}

/** Adds whitened vectors to the seeded ST rows: the np_shots dimension is treated as pure noise and zeroed. */
async function createWhitenedDb(): Promise<string> {
  const path = await createSeededDb(2);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    const noisy = ST_DIMS.indexOf('np_shots') + 1; // DuckDB list lambdas count from 1
    await conn.run(
      `UPDATE player_vector SET zw = list_transform(z, lambda x, i: CASE WHEN i = ${noisy} THEN 0.0 ELSE x END)
       WHERE position_group = 'ST'`,
    );
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}

let two: INestApplication;
let one: INestApplication;
let whitened: INestApplication;
beforeAll(async () => {
  whitened = await createTestApp({ DUCKDB_PATH: await createWhitenedDb() });
  two = await createTestApp({ DUCKDB_PATH: await createSeededDb(2) });
  one = await createTestApp({ DUCKDB_PATH: await createSeededDb(1) });
});
afterAll(async () => {
  await two.close();
  await one.close();
  await whitened.close();
});
const get = (app: INestApplication, url: string) => request(app.getHttpServer()).get(url);

describe('GET /players/:id/similar (noise-whitened build)', () => {
  it('takes the cosine of the whitened vectors and says so', async () => {
    const { body } = (await get(whitened, '/players/1/similar?limit=10').expect(200)) as {
      body: Similar;
    };
    expect(body.method).toBe('noise_whitened_cosine');
    const byName = Object.fromEntries(body.results.map((r) => [r.name, r]));
    // With np_shots zeroed, Target [np_goals 2] against Cousin [np_goals 2, npxg 1]: 2 / sqrt(5) = 0.894
    expect(byName['Cousin']?.score).toBe(0.894);
    expect(byName['Twin']?.score).toBe(1);
    // The explanation still reads the unwhitened z the profile shows
    expect(byName['Twin']?.shared_strengths.map((s) => s.metric_id)).toEqual([
      'np_goals',
      'np_shots',
    ]);
  });
});

describe('GET /players/:id/similar (two competitions)', () => {
  it('ranks same-group neighbours by weighted cosine and explains each pair', async () => {
    const { body } = (await get(two, '/players/1/similar?limit=10').expect(200)) as {
      body: Similar;
    };
    expect(body.available).toBe(true);
    expect(body.method).toBe('weighted_cosine');
    expect(body.position_group).toBe('ST');
    expect(body.results[0]).toHaveProperty('nickname');
    // Keeper is a GK (other group) and Fringe has no vector: neither is a candidate
    expect(body.results.map((r) => r.name)).toEqual(['Twin', 'Cousin', 'Orthogonal', 'Opposite']);
    const byName = Object.fromEntries(body.results.map((r) => [r.name, r]));
    expect(byName['Twin']?.score).toBe(1);
    expect(byName['Cousin']?.score).toBe(0.8); // hand-computed in similarity.math.test.ts
    expect(byName['Orthogonal']?.score).toBe(0);
    expect(byName['Opposite']?.score).toBe(-1);
    // Twin: min(z) np_goals 2, np_shots 1 are both shared strengths, strongest first
    expect(byName['Twin']?.shared_strengths.map((s) => s.metric_id)).toEqual([
      'np_goals',
      'np_shots',
    ]);
    expect(byName['Twin']?.biggest_difference).toMatchObject({
      metric_id: 'np_goals',
      higher: 'other',
    });
    expect(byName['Twin']?.role_label).toBe('Poacher');
    expect(body.caveats.join(' ')).toMatch(/pooled across every loaded competition-season/);
  });

  it('applies otherCompsOnly when two competitions are loaded', async () => {
    const { body } = (await get(two, '/players/1/similar?otherCompsOnly=true').expect(200)) as {
      body: Similar;
    };
    expect(body.filters.other_comps_only).toEqual({
      requested: true,
      available: true,
      applied: true,
      reason: null,
    });
    expect(body.results.map((r) => r.name)).toEqual(['Cousin', 'Opposite']);
    expect(body.results.every((r) => r.comp_season === '9002_1')).toBe(true);
  });

  it('filters by maxAge and says that unknown ages were left out', async () => {
    const { body } = (await get(two, '/players/1/similar?maxAge=25').expect(200)) as {
      body: Similar;
    };
    expect(body.results.map((r) => r.name)).toEqual(['Cousin', 'Orthogonal']);
    expect(body.caveats.join(' ')).toMatch(/1 candidate\(s\) with an unknown age/);
  });

  it('filters by maxMinutes and respects limit', async () => {
    const small = (await get(two, '/players/1/similar?maxMinutes=1200').expect(200))
      .body as Similar;
    expect(small.results.map((r) => r.name)).toEqual(['Cousin', 'Orthogonal']);
    const limited = (await get(two, '/players/1/similar?limit=1').expect(200)).body as Similar;
    expect(limited.results).toHaveLength(1);
    expect(limited.pool_size).toBe(4);
  });

  it('answers 200 with a reason for a player under the minutes bar, 404 for unknown, 400 for bad limit', async () => {
    const fringe = (await get(two, '/players/7/similar').expect(200)).body as Similar;
    expect(fringe).toMatchObject({ available: false, results: [] });
    expect(fringe.reason).toMatch(/not reached 900 minutes/);
    await get(two, '/players/999/similar').expect(404);
    await get(two, '/players/1/similar?comp=nope').expect(404);
    await get(two, '/players/1/similar?limit=11').expect(400);
  });

  it('sends an ETag for the data version', async () => {
    const res = await get(two, '/players/1/similar').expect(200);
    expect(res.headers['etag']).toBeDefined();
  });
});

describe('otherCompsOnly with a single competition', () => {
  it('is reported unavailable with a reason, not applied, and results come from the one competition', async () => {
    const { body } = (await get(one, '/players/1/similar?otherCompsOnly=true').expect(200)) as {
      body: Similar;
    };
    expect(body.filters.other_comps_only.requested).toBe(true);
    expect(body.filters.other_comps_only.available).toBe(false);
    expect(body.filters.other_comps_only.applied).toBe(false);
    expect(body.filters.other_comps_only.reason).toMatch(/Only one competition-season is loaded/);
    expect(body.results.map((r) => r.name)).toEqual(['Twin', 'Orthogonal']);
    expect(body.caveats.join(' ')).not.toMatch(/pooled across/);
  });
});

describe('similar on the synthetic fixture (fixture A, one competition)', () => {
  it('explains that nobody there has a profile, and that the cross-competition filter is unavailable', async () => {
    const app = await createTestApp({ DATA_DIR });
    try {
      const { body } = (await get(app, '/players/90110/similar?otherCompsOnly=true').expect(
        200,
      )) as { body: Similar };
      expect(body.available).toBe(false);
      expect(body.reason).toMatch(/No similarity profile/);
      expect(body.filters.other_comps_only).toMatchObject({ available: false, applied: false });
      expect(body.filters.other_comps_only.reason).toMatch(/Only one competition-season/);
    } finally {
      await app.close();
    }
  });
});
