import type { INestApplication } from '@nestjs/common';
import { DuckDBInstance } from '@duckdb/node-api';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createTestApp } from './test-app';

/**
 * Hand-built season: team 10 played 38 matches with 62.32 xG for (1.64 per match). Players 5
 * (out) and 2 (in) have ten 90-minute matches (101-110). Seeded per-90 rates: both 0.35 npxG and
 * 0.1 xA; goals 0.4 vs 0.6. Their shrinkage rows equal the raw rates, with a posterior sd of 0.05
 * per component and a unit variance equal to the rate (a Poisson count); player 1 has none.
 */
async function seededDb(withFormation = false): Promise<string> {
  const path = await createSeededDb(1);
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  try {
    for (const [player, goals] of [
      [5, 0.4],
      [2, 0.6],
    ] as const) {
      for (const [metric, rate] of [
        ['np_goals', goals],
        ['npxg', 0.35],
        ['xa', 0.1],
      ] as const) {
        await conn.run(
          `INSERT INTO player_season_shrunk VALUES ('9001_1', ${player}, '${metric}', 900, ${rate}, ${rate * 0.7}, ${rate * 1.3}, 0.05, ${rate}, 50, 40, 60)`,
        );
      }
    }
    await conn.run(
      `INSERT INTO team_season VALUES ('9001_1', 10, 38, 60, 70, 40, 0, 0, 62.32, 40, 58, 58, NULL, NULL, NULL, NULL, NULL, 1, 1, 1, NULL, 1, NULL, NULL, NULL, NULL, 0, 0, NULL, NULL)`,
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
          `INSERT INTO player_match (match_id, player_id, team_id, minutes, started, position_group) VALUES (${id}, ${player}, ${team}, 90, TRUE, 'ST')`,
        );
      }
      if (withFormation) {
        // Team 10 lines up 4-4-2 in every match; the eleven starters are invented ids (200+).
        await conn.run(`INSERT INTO team_match_formation VALUES (${id}, 10, '442')`);
        for (const [i, position] of XI_442.entries()) {
          await conn.run(
            `INSERT INTO player_match VALUES (${id}, ${200 + i}, 10, 90, TRUE, 'ST', '${position}')`,
          );
        }
      }
      // Player 5 scores (xG 0.2) in the first half of the season only.
      const goal = n <= 5;
      await conn.run(
        `INSERT INTO shots VALUES ('00000000-0000-0000-0001-${String(id).padStart(12, '0')}', ${id}, 10, 5, 108, 40, 10, 'Right Foot', 'Normal', 'Open Play', NULL, FALSE, FALSE, NULL, NULL, NULL, FALSE, ${goal ? "'Goal'" : "'Saved'"}, ${goal}, 0.2, 0.2, NULL, NULL, NULL, FALSE, FALSE, FALSE, NULL, NULL, NULL)`,
      );
    }
    if (withFormation) {
      // Minutes per exact position over the season: keeper, a striker pair, and a left winger.
      for (const [player, position, minutes] of [
        [6, 'Goalkeeper', 3000],
        [1, 'Right Center Forward', 2000],
        [5, 'Left Center Forward', 1100],
        [5, 'Right Center Forward', 100],
        [7, 'Left Wing', 90],
      ] as const) {
        await conn.run(
          `INSERT INTO player_match_position VALUES (101, ${player}, 10, '${position}', NULL, ${minutes})`,
        );
      }
    }
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
  return path;
}

const XI_442 = [
  'Goalkeeper',
  'Right Back',
  'Right Center Back',
  'Left Center Back',
  'Left Back',
  'Right Midfield',
  'Right Center Midfield',
  'Left Center Midfield',
  'Left Midfield',
  'Right Center Forward',
  'Left Center Forward',
];

let app: INestApplication;
let formationApp: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await seededDb() });
  formationApp = await createTestApp({ DUCKDB_PATH: await seededDb(true) });
});
afterAll(async () => {
  await app.close();
  await formationApp.close();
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

describe('GET /teams/:id/lineup with a recorded formation', () => {
  it('draws the most-used formation and fills each slot from the exact position', async () => {
    const res = await request(formationApp.getHttpServer()).get('/teams/10/lineup').expect(200);
    expect(res.body.formation).toBe('4-4-2');
    expect(res.body.slots).toHaveLength(11);
    const at = (position: string) =>
      res.body.slots.find((s: { position: string }) => s.position === position);
    expect(at('Goalkeeper').player).toMatchObject({ player_id: 6 });
    expect(at('Right Center Forward').player).toMatchObject({ player_id: 1 });
    // Player 5 has more minutes on the left, so a player is never used twice.
    expect(at('Left Center Forward').player).toMatchObject({ player_id: 5 });
    expect(at('Right Back').player).toBeNull();
    expect(at('Left Midfield')).toMatchObject({ position_group: 'AM_W', slot_id: 'AM_W1' });
    expect(at('Right Midfield').x).toBeGreaterThan(at('Left Midfield').x);
  });

  it('falls back to a player of the same side and role, and says so', async () => {
    const res = await request(formationApp.getHttpServer()).get('/teams/10/lineup').expect(200);
    const left = res.body.slots.find((s: { position: string }) => s.position === 'Left Midfield');
    expect(left.player).toMatchObject({ player_id: 7 });
    expect(res.body.caveats[0]).toContain('most-used starting formation (10 of 10 matches)');
    expect(res.body.caveats[1]).toContain('One slot shows');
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

  it('gives the 80% posterior predictive range', async () => {
    const res = await http().post('/squad-lab/whatif').send(body()).expect(200);
    // Contribution 0.5 -> 0.7: rate variance 0.005 + 0.005, noise (0.5 + 0.7) / (0.6 x 38) = 0.0526;
    // sd 0.2502, so 0.6 x 0.2502 x 1.2816 = 0.1924 either side of the 0.12 shrunk change.
    expect(res.body.range).toMatchObject({
      xg_for_per_match_low: -0.1,
      xg_for_per_match_high: 0.3,
    });
    expect(res.body.range.method).toContain('posterior predictive');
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

  it('omits the range with a reason when a player has no shrinkage estimate', async () => {
    // Player 1 has per-90 rows but no shrinkage rows: a swap involving them has an estimate but no range.
    const res = await http()
      .post('/squad-lab/whatif')
      .send(body({ incomingId: 1 }))
      .expect(200);
    expect(res.body.available).toBe(true);
    expect(res.body.range).toBeNull();
    expect(res.body.range_reason).toContain('no shrinkage estimate');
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
