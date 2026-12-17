import type { INestApplication } from '@nestjs/common';
import { DuckDBInstance } from '@duckdb/node-api';
import type { Dashboard } from '@scoutlens/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createTestApp } from './test-app';

/**
 * The profile's key-metrics card with shrinkage rows. Player 1 (Target) has published per-90 rows
 * and an interval on np_goals; player 7 (Fringe, 90 minutes) has no published row at all, only an
 * estimate, which the card must show flagged as one.
 */
async function seeded(): Promise<string> {
  const path = await createSeededDb(1);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    await conn.run(
      `INSERT INTO player_season_shrunk VALUES
       ('9001_1', 1, 'np_goals', 1200, 0.38, 0.3, 0.47, 0.07, 0.38, 60, 45, 74),
       ('9001_1', 7, 'np_goals', 320, 0.31, 0.15, 0.55, 0.15, 0.31, 48, 20, 80)`,
    );
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await seeded() });
});
afterAll(async () => {
  await app.close();
});

const rowsOf = async (id: number) => {
  const dash = (await request(app.getHttpServer()).get(`/players/${id}/dashboard`).expect(200))
    .body as Dashboard;
  const card = dash.charts.find((c) => c.id === 'key_metrics_table');
  return { card, rows: card?.rows ?? [] };
};

describe('key metrics with shrinkage intervals', () => {
  it('adds the shrunk value and its interval to a published row', async () => {
    const { rows } = await rowsOf(1);
    const goals = rows.find((r) => r.metric_id === 'np_goals');
    expect(goals).toMatchObject({
      estimated: false,
      percentile: expect.any(Number),
      shrunk: 0.38,
      interval_lo: 0.3,
      interval_hi: 0.47,
      percentile_lo: 45,
      percentile_hi: 74,
    });
    // A metric with no shrinkage row carries no interval fields.
    const other = rows.find((r) => r.metric_id !== 'np_goals');
    expect(other).toBeDefined();
    expect(other).not.toHaveProperty('interval_lo');
  });

  it('shows a player under the minutes bar with estimates, flagged as such', async () => {
    const { card, rows } = await rowsOf(7);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      metric_id: 'np_goals',
      estimated: true,
      reliable: false,
      per90: 0.31,
      percentile: 48,
      interval_lo: 0.15,
      interval_hi: 0.55,
      percentile_lo: 20,
      percentile_hi: 80,
    });
    expect(card?.caveats.join(' ')).toContain('Estimates, not published figures');
  });
});
