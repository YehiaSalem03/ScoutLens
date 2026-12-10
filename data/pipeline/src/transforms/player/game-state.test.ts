import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, addShots, newDb, q } from './test-support.ts';

/**
 * One match, Ten (10) at home to Twenty (20); every period lasts exactly 45:00, so the clock
 * and elapsed seconds line up except that period 2 starts at 45:00 on the clock (2700 s).
 *   20:00 P1 scores for Ten            Ten +1 from 1200 s
 *   50:00 P3 scores for Twenty         level from 3000 s
 *   70:00 own goal for Twenty          Ten -1 from 4200 s
 * Ten's timeline is therefore [0,1200) level, [1200,3000) ahead, [3000,4200) level, [4200,5400] behind.
 * P1 and P2 start for Ten (P2 is replaced at 60:00 by P4), P3 starts for Twenty.
 */
const cfg = { ...defaultPlayerMetricConfig(), minMinutesLeague: 10 };

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: [
      { player: 1, match: 1, minutes: 90, spells: [['ST', 90]] },
      { player: 2, match: 1, minutes: 60, spells: [['AM_W', 60]] },
      { player: 3, match: 1, team: 20, minutes: 90, spells: [['ST', 90]] },
      { player: 4, match: 1, minutes: 30, started: false, spells: [['AM_W', 30]] },
    ],
  });
  await addEvents(duck, [
    { id: 100, player: null, type: 'Half End', period: 1, minute: 45 },
    { id: 101, player: null, type: 'Half End', period: 2, minute: 90 },
    { id: 102, player: null, type: 'Own Goal For', team: 20, period: 2, minute: 70 },
    { id: 103, player: 2, type: 'Substitution', period: 2, minute: 60, tMs: 900000 },
    { id: 104, player: 1, type: 'Pressure', x: 60, y: 40, period: 2, minute: 80 },
  ]);
  await duck.conn.run(`INSERT INTO substitutions VALUES (1, 10, 900000, 60, 2, 4)`);
  await addShots(duck, [
    { id: 1, player: 1, xg: 0.1, clock: [10, 0] },
    { id: 2, player: 1, xg: 0.2, goal: true, clock: [20, 0] },
    { id: 3, player: 1, xg: 0.1, clock: [30, 0] },
    { id: 4, player: 3, team: 20, xg: 0.3, goal: true, clock: [50, 0] },
    { id: 5, player: 3, team: 20, xg: 0.1, clock: [55, 0] },
  ]);
  await applyPlayerMetrics(duck.conn, cfg);
});
afterAll(() => duck.close());

describe('match_state_timeline', () => {
  it('turns goals and own goals into score-difference intervals for each team', async () => {
    const ten = await q(
      duck,
      'SELECT start_s, end_s, diff FROM match_state_timeline WHERE team_id = 10 ORDER BY start_s',
    );
    expect(ten).toEqual([
      { start_s: 0, end_s: 1200, diff: 0 },
      { start_s: 1200, end_s: 3000, diff: 1 },
      { start_s: 3000, end_s: 4200, diff: 0 },
      { start_s: 4200, end_s: 5400, diff: -1 },
    ]);
    const twenty = await q(
      duck,
      'SELECT diff FROM match_state_timeline WHERE team_id = 20 ORDER BY start_s',
    );
    expect(twenty.map((r) => (r as { diff: number }).diff)).toEqual([0, -1, 0, 1]);
  });
});

describe('player_season_state_metric', () => {
  async function minutes(player: number) {
    const r = await q<{ state: string; minutes: number }>(
      duck,
      `SELECT state, minutes FROM player_season_state_metric WHERE player_id = ${player} AND metric_id = 'np_shots'`,
    );
    return Object.fromEntries(r.map((x) => [x.state, x.minutes]));
  }

  it('splits each on-pitch interval across the states it spans', async () => {
    expect(await minutes(1)).toEqual({ winning: 30, drawing: 40, losing: 20 });
    expect(await minutes(2)).toEqual({ winning: 30, drawing: 30, losing: 0 });
    expect(await minutes(3)).toEqual({ winning: 20, drawing: 40, losing: 30 });
  });

  it('starts a substitute when his Substitution event fired', async () => {
    expect(await minutes(4)).toEqual({ winning: 0, drawing: 10, losing: 20 });
  });

  it('adds state minutes up to match minutes, give or take one', async () => {
    const r = await q<{ player_id: number; s: number; m: number }>(
      duck,
      `SELECT sm.player_id, sum(sm.minutes) AS s, any_value(pm.minutes) AS m
       FROM player_season_state_metric sm JOIN player_match pm ON pm.player_id = sm.player_id
       WHERE sm.metric_id = 'np_shots' GROUP BY sm.player_id`,
    );
    expect(r).toHaveLength(4);
    for (const x of r) expect(Math.abs(x.s - x.m), `P${x.player_id}`).toBeLessThanOrEqual(1);
  });

  it('counts an action under the state it happened in, and a goal under the score before it', async () => {
    const shots = async (player: number) => {
      const r = await q<{ state: string; total: number }>(
        duck,
        `SELECT state, total FROM player_season_state_metric WHERE player_id = ${player} AND metric_id = 'np_shots'`,
      );
      return Object.fromEntries(r.map((x) => [x.state, x.total]));
    };
    // P1: 10:00 level, 20:00 goal (still level), 30:00 ahead.
    expect(await shots(1)).toEqual({ winning: 1, drawing: 2, losing: 0 });
    // P3: 50:00 goal (still behind), 55:00 level.
    expect(await shots(3)).toEqual({ winning: 0, drawing: 1, losing: 1 });
  });

  it('gives a per-90 figure per state from the minutes in it, and none for a state never played', async () => {
    const r = await q<{ state: string; per90: number | null }>(
      duck,
      `SELECT state, per90 FROM player_season_state_metric WHERE player_id = 1 AND metric_id = 'pressures'`,
    );
    const by = Object.fromEntries(r.map((x) => [x.state, x.per90]));
    expect(by['losing']).toBeCloseTo((1 * 90) / 20, 9);
    expect(by['winning']).toBe(0);
    const [p2] = await q<{ per90: number | null }>(
      duck,
      `SELECT per90 FROM player_season_state_metric WHERE player_id = 2 AND metric_id = 'pressures' AND state = 'losing'`,
    );
    expect(p2?.per90).toBeNull();
  });

  it('only splits the metrics flagged gameState and leaves the model-based one out when no xG was applied', async () => {
    const r = await q<{ metric_id: string }>(
      duck,
      'SELECT DISTINCT metric_id FROM player_season_state_metric ORDER BY 1',
    );
    expect(r.map((x) => x.metric_id)).toEqual([
      'interceptions',
      'np_shots',
      'npxg',
      'pressures',
      'progressive_carries',
      'progressive_passes',
    ]);
  });

  it('is idempotent', async () => {
    const before = await q(duck, 'SELECT * FROM player_season_state_metric ORDER BY ALL');
    await applyPlayerMetrics(duck.conn, cfg);
    expect(await q(duck, 'SELECT * FROM player_season_state_metric ORDER BY ALL')).toEqual(before);
  });
});
