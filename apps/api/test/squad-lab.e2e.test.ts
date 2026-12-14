import type { INestApplication } from '@nestjs/common';
import { DuckDBInstance } from '@duckdb/node-api';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createTestApp } from './test-app';

/**
 * Hand-built season: team 10 played 38 matches with 62.32 xG for (1.64 per match). Players 5
 * (out) and 2 (in) have ten 90-minute matches (101-110). Player 5 scores in the first five and
 * not in the last five (a split-half gap of 1.0 goal per 90, so a standard error of 0.5); player
 * 2 is constant (error 0). Seeded per-90 rates: both 0.35 npxG and 0.1 xA; goals 0.4 vs 0.6.
 */
async function seededDb(): Promise<string> {
  const path = await createSeededDb(1);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    await conn.run(
      `INSERT INTO team_season VALUES ('9001_1', 10, 38, 60, 70, 40, 0, 0, 62.32, 40, 58, 58, NULL, NULL, NULL, NULL, NULL, 1, 1, 1, NULL, 1, NULL, NULL, NULL, NULL)`,
    );
    for (let n = 1; n <= 10; n++) {
      const id = 100 + n;
      await conn.run(
        `INSERT INTO matches VALUES (${id}, '9001_1', '2015-09-${String(n).padStart(2, '0')}', 'Regular Season', 10, 11, 1, 0, NULL, NULL)`,
      );
      for (const [player, team] of [
        [5, 10],
        [2, 11],
      ] as const) {
        await conn.run(
          `INSERT INTO player_match VALUES (${id}, ${player}, ${team}, 90, TRUE, 'ST')`,
        );
      }
      // Player 5 scores (xG 0.2) in the first half of the season only.
      const goal = n <= 5;
      await conn.run(
        `INSERT INTO shots VALUES ('00000000-0000-0000-0001-${String(id).padStart(12, '0')}', ${id}, 10, 5, 108, 40, 10, 'Right Foot', 'Normal', 'Open Play', NULL, FALSE, FALSE, NULL, NULL, NULL, FALSE, ${goal ? "'Goal'" : "'Saved'"}, ${goal}, 0.2, 0.2, NULL, NULL)`,
      );
    }
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await seededDb() });
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());
const body = (over: Record<string, unknown> = {}) => ({
  teamId: 10,
  slot: 'ST1',
  outgoingId: 5,
  incomingId: 2,
  minutesShare: 0.6,
  finishingRegresses: false,
  adjustment: 1,
  ...over,
});

describe('GET /teams/:id/lineup', () => {
  it('fills each slot with the n-th player of the group by minutes, and leaves unfilled slots empty', async () => {
    const res = await http().get('/teams/10/lineup').expect(200);
    expect(res.body).toMatchObject({
      team_id: 10,
      comp_season: '9001_1',
      matches: 38,
      formation: '4-2-3-1',
    });
    expect(res.body.slots).toHaveLength(11);
    const slot = (id: string) => res.body.slots.find((s: { slot_id: string }) => s.slot_id === id);
    expect(slot('ST1').player).toMatchObject({ player_id: 1, name: 'Target', minutes: 2000 });
    expect(slot('ST1').player).toHaveProperty('nickname');
    expect(slot('ST1').player.minutes_share).toBeCloseTo(2000 / (38 * 90), 9);
    expect(slot('GK1').player).toMatchObject({ player_id: 6 });
    expect(slot('CB1').player).toBeNull();
    expect(res.body.caveats[0]).toContain('display layout');
    expect(res.headers['etag']).toBeDefined();
  });

  it('answers 404 for an unknown team or competition-season', async () => {
    await http().get('/teams/999999/lineup').expect(404);
    await http().get('/teams/10/lineup?comp=nope').expect(404);
  });
});

describe('POST /squad-lab/whatif', () => {
  it('estimates the change with goals persisting: (0.6 + 0.1 - 0.4 - 0.1) x 0.6 = 0.12 per match', async () => {
    const res = await http().post('/squad-lab/whatif').send(body()).expect(200);
    expect(res.body).toMatchObject({
      available: true,
      reason: null,
      badge: 'Estimate',
      matches: 38,
    });
    expect(res.body.current.xg_for_per_match).toBe(1.6);
    expect(res.body.projected.xg_for_per_match).toBe(1.8);
    expect(res.body.delta.xg_for_per_match).toBe(0.1);
    // 0.12 x 38 = 4.56, rounded to the nearest half goal.
    expect(res.body.delta.season_goals).toBe(4.5);
    expect(res.body.outgoing.contribution_per90).toBeCloseTo(0.5, 9);
    expect(res.body.incoming.contribution_per90).toBeCloseTo(0.7, 9);
    expect(res.body.assumptions.join(' ')).toContain('Finishing persists');
  });

  it('gives a split-half range: 0.5 standard error x 0.6 = 0.3 either side', async () => {
    const res = await http().post('/squad-lab/whatif').send(body()).expect(200);
    expect(res.body.range).toMatchObject({
      xg_for_per_match_low: -0.2,
      xg_for_per_match_high: 0.4,
      season_goals_low: -7,
      season_goals_high: 16,
    });
    expect(res.body.range_reason).toBeNull();
  });

  it('with finishing regressing both players have 0.35 npxG, so the change is 0', async () => {
    const res = await http()
      .post('/squad-lab/whatif')
      .send(body({ finishingRegresses: true }))
      .expect(200);
    expect(res.body.delta).toMatchObject({ xg_for_per_match: 0, season_goals: 0 });
    expect(Object.is(res.body.delta.season_goals, 0)).toBe(true);
    expect(res.body.assumptions.join(' ')).toContain('Finishing regresses');
  });

  it('never estimates xG against, and says why', async () => {
    const res = await http().post('/squad-lab/whatif').send(body()).expect(200);
    expect(res.body.delta.xg_against).toEqual({
      available: false,
      reason:
        'Not estimated: event data cannot attribute chances conceded to an individual defender.',
    });
  });

  it('omits the range with a reason when a player has too few minutes in a half', async () => {
    // Player 1 has no match rows at all: a swap involving them has an estimate but no range.
    const res = await http()
      .post('/squad-lab/whatif')
      .send(body({ incomingId: 1 }))
      .expect(200);
    expect(res.body.available).toBe(true);
    expect(res.body.range).toBeNull();
    expect(res.body.range_reason).toContain('450 minutes');
  });

  it('is unavailable, with a reason, for the same player or one with no per-90 figures', async () => {
    const same = await http()
      .post('/squad-lab/whatif')
      .send(body({ incomingId: 5 }))
      .expect(200);
    expect(same.body).toMatchObject({ available: false, delta: null });
    expect(same.body.reason).toContain('same player');
    // Player 7 (Fringe) is under the minutes bar and has no metric rows.
    const fringe = await http()
      .post('/squad-lab/whatif')
      .send(body({ incomingId: 7 }))
      .expect(200);
    expect(fringe.body.available).toBe(false);
    expect(fringe.body.reason).toContain('Fringe');
  });

  it('rejects out-of-range sliders and unknown slots with 400, unknown ids with 404', async () => {
    await http()
      .post('/squad-lab/whatif')
      .send(body({ minutesShare: 0.01 }))
      .expect(400);
    await http()
      .post('/squad-lab/whatif')
      .send(body({ adjustment: 3 }))
      .expect(400);
    await http()
      .post('/squad-lab/whatif')
      .send(body({ slot: 'XX9' }))
      .expect(400);
    await http()
      .post('/squad-lab/whatif')
      .send(body({ teamId: 999999 }))
      .expect(404);
    await http()
      .post('/squad-lab/whatif')
      .send(body({ incomingId: 999999 }))
      .expect(404);
    // Player 2 played for team 11, not team 10: not a valid outgoing player.
    await http()
      .post('/squad-lab/whatif')
      .send(body({ outgoingId: 2, incomingId: 5 }))
      .expect(404);
  });
});
