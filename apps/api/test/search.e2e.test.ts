import type { INestApplication } from '@nestjs/common';
import { DuckDBInstance } from '@duckdb/node-api';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createRatingsDb } from './seed-ratings';
import { createTestApp } from './test-app';

interface Row {
  player_id: number;
  name: string;
  score: number | null;
  matched: { metric_id: string; percentile: number; weight: number | null; min: number | null }[];
}
interface Page {
  items: Row[];
  total: number;
  sort: string;
  excluded_low_minutes: number;
}
interface ApiError {
  statusCode: number;
  issues?: { path: string; message: string }[];
}

/**
 * The seeded database: 9001_1 strikers Target (1, np_goals 90), Twin (2, 70) and Orthogonal (5, 40)
 * have percentiles, Fringe (7) has none. `dispossessed` (fewer is better) is added so a stored
 * percentile of 20 means "dispossessed a lot", and the score must treat it as 20, not 80.
 */
let app: INestApplication;
beforeAll(async () => {
  const path = await createSeededDb(2);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  for (const [id, pct] of [
    [1, 20],
    [2, 80],
    [5, 50],
  ] as const)
    await conn.run(
      `INSERT INTO player_season_metric VALUES ('9001_1', ${id}, 'dispossessed', 40, 2, ${pct}, 40)`,
    );
  conn.closeSync();
  instance.closeSync();
  app = await createTestApp({ DUCKDB_PATH: path });
});
afterAll(async () => {
  await app.close();
});
const get = (url: string) => request(app.getHttpServer()).get(url);
const ids = (p: Page) => p.items.map((r) => r.player_id);

describe('GET /players/search scored', () => {
  it('scores the weighted mean of percentiles, sorts by score by default and counts the unscored', async () => {
    const { body } = (await get(
      '/players/search?pos=ST&comp=9001_1&weights=np_goals:3,xa:1',
    ).expect(200)) as { body: Page };
    expect(body.sort).toBe('score');
    expect(ids(body)).toEqual([1, 2, 5]);
    expect(body.items.map((r) => r.score)).toEqual([90, 70, 40]);
    expect(body.total).toBe(3);
    // Fringe is a striker in this competition with no percentiles at all.
    expect(body.excluded_low_minutes).toBe(1);
    expect(body.items[0]?.matched).toEqual([
      expect.objectContaining({ metric_id: 'np_goals', percentile: 90, weight: 3, min: null }),
      expect.objectContaining({ metric_id: 'xa', percentile: 90, weight: 1, min: null }),
    ]);
  });

  it('weights count in the mean and a fewer-is-better percentile is already "high = good"', async () => {
    const { body } = (await get(
      '/players/search?pos=ST&comp=9001_1&weights=np_goals:1,dispossessed:3',
    ).expect(200)) as { body: Page };
    // (90 + 3 x 20) / 4 = 37.5 ; (70 + 3 x 80) / 4 = 77.5 ; (40 + 3 x 50) / 4 = 47.5
    expect(ids(body)).toEqual([2, 5, 1]);
    expect(body.items.map((r) => r.score)).toEqual([77.5, 47.5, 37.5]);
  });

  it('applies percentile floors, and a floor alone leaves the order alone', async () => {
    const { body } = (await get('/players/search?pos=ST&comp=9001_1&min=np_goals:60').expect(
      200,
    )) as { body: Page };
    expect(body.sort).toBe('minutes');
    expect(ids(body).sort()).toEqual([1, 2]);
    expect(body.items.every((r) => r.score === null)).toBe(true);
    expect(body.items[0]?.matched[0]).toMatchObject({
      metric_id: 'np_goals',
      min: 60,
      weight: null,
    });
    const both = (await get(
      '/players/search?pos=ST&comp=9001_1&weights=np_goals:2&min=dispossessed:30',
    ).expect(200)) as { body: Page };
    // Target is dispossessed too often (percentile 20) and drops out.
    expect(ids(both.body)).toEqual([2, 5]);
  });

  it('filters by role label and is untouched without criteria', async () => {
    const { body } = (await get('/players/search?role=Poacher&pos=ST&comp=9001_1').expect(200)) as {
      body: Page;
    };
    expect(ids(body).sort()).toEqual([1, 2, 5]);
    expect(body.excluded_low_minutes).toBe(0);
    expect(body.items.every((r) => r.score === null && r.matched.length === 0)).toBe(true);
    const none = (await get('/players/search?role=Nobody&pos=ST').expect(200)) as { body: Page };
    expect(none.body.total).toBe(0);
  });

  it('answers 400 with every problem listed', async () => {
    const noPos = (await get('/players/search?weights=np_goals:1').expect(400)) as {
      body: ApiError;
    };
    expect(noPos.body.issues?.map((i) => i.path)).toContain('pos');
    const bad = (await get(
      '/players/search?pos=CB&weights=nope:1,np_goals:2,clearances:1,tackles_won:9&min=interceptions:100',
    ).expect(400)) as { body: ApiError };
    expect(bad.body.statusCode).toBe(400);
    expect(bad.body.issues).toHaveLength(5);
    await get('/players/search?pos=ST&min=np_goals:50&sort=score').expect(400);
  });
});

describe('GET /players/search by midfield role', () => {
  let rated: INestApplication;
  beforeAll(async () => {
    rated = await createTestApp({ DUCKDB_PATH: await createRatingsDb() });
  });
  afterAll(async () => {
    await rated.close();
  });
  const found = async (query: string) => {
    const res = await request(rated.getHttpServer())
      .get(`/players/search?pageSize=50&${query}`)
      .expect(200);
    return ids(res.body as Page).sort((a, b) => a - b);
  };

  it('lists the 6s or the 8s, with a player between roles in both', async () => {
    expect(await found('midfield=six')).toEqual([301, 303, 304, 305]);
    expect(await found('midfield=eight')).toEqual([302, 304, 307, 308]);
    expect(await found('midfield=six&pos=CB')).toEqual([]);
  });

  it('rejects any other value', async () => {
    await request(rated.getHttpServer()).get('/players/search?midfield=ten').expect(400);
  });

  it('finds nobody, without failing, where the data has no ratings', async () => {
    const res = await get('/players/search?midfield=six').expect(200);
    expect((res.body as Page).total).toBe(0);
  });
});
