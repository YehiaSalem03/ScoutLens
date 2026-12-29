import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSpeedDb, RUN_METRES, SPEED_EXTRAS, ST_DIMS } from './seed-db';
import { createTestApp } from './test-app';

interface Speed {
  percentile: number;
  runs: number;
  pool_size: number;
}
interface Dimension {
  metric_id: string;
  pct_target?: number;
  pct_other?: number;
}
interface Similar {
  method: string;
  dimensions: number;
  speed_counted: boolean;
  speed_on_ball: Speed | null;
  results: {
    player_id: number;
    score: number;
    speed_on_ball: Speed | null;
    shared_strengths: Dimension[];
    biggest_difference: Dimension | null;
  }[];
}
interface Card {
  id: string;
  has_data: boolean;
  empty_reason: string | null;
  labels: string[];
  rows: Record<string, unknown>[];
  caveats: string[];
}

/** Target and Twin, and the extra strikers: everyone with 20 runs, keeper apart. */
const POOL = SPEED_EXTRAS + 2;

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createSpeedDb() });
});
afterAll(async () => {
  await app.close();
});
const get = async <T>(url: string): Promise<T> =>
  (await request(app.getHttpServer()).get(url).expect(200)).body as T;
const similar = (id: number) => get<Similar>(`/players/${id}/similar?limit=10`);
const cards = async (url: string) => (await get<{ charts: Card[] }>(url)).charts;

describe('speed on the ball', () => {
  it('joins the similarity score as one more dimension, with percentiles to explain it', async () => {
    const body = await similar(1);
    expect(body.method).toBe('noise_whitened_cosine');
    expect(body.speed_counted).toBe(true);
    expect(body.dimensions).toBe(ST_DIMS.length + 1);
    expect(body.speed_on_ball).toEqual({
      percentile: ((POOL - 0.5) / POOL) * 100,
      runs: 30,
      pool_size: POOL,
    });
    const twin = body.results.find((r) => r.player_id === 2)!;
    expect(twin.shared_strengths.find((d) => d.metric_id === 'speed_on_ball')).toMatchObject({
      pct_target: body.speed_on_ball!.percentile,
      pct_other: twin.speed_on_ball!.percentile,
    });
    // Target's double who rarely carries: no figure, and speed cannot explain the pair.
    const still = body.results.find((r) => r.player_id === 99)!;
    expect(still.speed_on_ball).toBeNull();
    expect(JSON.stringify(still)).not.toContain('"metric_id":"speed_on_ball"');
  });

  it('gives the profile a percentile card and counts speed in the preview note', async () => {
    const charts = await cards('/players/1/dashboard');
    const card = charts.find((c) => c.id === 'speed_on_ball')!;
    expect(card.rows).toEqual([
      expect.objectContaining({ runs: 30, pool_size: POOL, pool_label: `${POOL} strikers` }),
    ]);
    expect(charts.find((c) => c.id === 'similar_preview')!.caveats.join(' ')).toContain(
      `${ST_DIMS.length} per-90 metrics and speed on the ball`,
    );
    const rare = await cards('/players/99/dashboard');
    expect(rare.find((c) => c.id === 'speed_on_ball')).toMatchObject({
      has_data: false,
      empty_reason: 'Too few runs with the ball to say.',
    });
    const keeper = await cards('/players/6/dashboard');
    expect(keeper.find((c) => c.id === 'speed_on_ball')!.empty_reason).toMatch(/goalkeepers/);
  });

  it('adds a row and a spoke to a comparison only when every player has a figure', async () => {
    const both = await cards('/compare?ids=1,2');
    const table = both.find((c) => c.id === 'metric_table')!;
    expect(table.rows.at(-1)).toMatchObject({
      metric_id: 'speed_on_ball',
      leader_player_id: 1,
    });
    const radar = both.find((c) => c.id === 'radar_overlay')!;
    expect(radar.labels.at(-1)).toBe('Speed on the ball');
    for (const row of radar.rows)
      for (const value of row['values'] as Record<string, unknown>[])
        expect(value).toMatchObject({
          pool_size: expect.any(Number),
          pool_label: expect.any(String),
        });

    const one = await cards('/compare?ids=1,99');
    expect(one.find((c) => c.id === 'radar_overlay')!.labels).not.toContain('Speed on the ball');
  });

  it('never sends a speed, only the percentile and what it rests on', async () => {
    const bodies = await Promise.all(
      ['/players/1/similar', '/players/1/dashboard', '/players/1/report', '/compare?ids=1,2'].map(
        (url) => get<unknown>(url),
      ),
    );
    const text = JSON.stringify(bodies);
    expect(text).not.toMatch(/km\/h|\bm\/s\b|\bkph\b|\bmph\b/i);
    // Target's own figure, in either unit.
    const metresPerSecond = RUN_METRES / 2.3;
    expect(text).not.toContain(`:${metresPerSecond},`);
    expect(text).not.toContain(`:${metresPerSecond * 3.6},`);
    const keys = new Set(text.match(/"[a-z_]*speed[a-z_]*"(?=:)/g));
    expect([...keys].sort()).toEqual(['"speed_counted"', '"speed_on_ball"']);
    const { speed_on_ball, results } = await similar(1);
    for (const speed of [speed_on_ball, ...results.map((r) => r.speed_on_ball)])
      if (speed) expect(Object.keys(speed).sort()).toEqual(['percentile', 'pool_size', 'runs']);
  });
});
