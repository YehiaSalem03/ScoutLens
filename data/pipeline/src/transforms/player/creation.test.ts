import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, addShots, newDb, q } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * One match. Players 1-4 play for team 10, player 5 for team 20. Events are inserted in match order,
 * so their idx is their position below. Every number in the comments is counted by hand.
 *
 * Possession 1 (team 10), a goal worth 0.3 xG:
 *   P4 interception won, P1 pass, [P5 tackle won for team 20], P2 pass (key pass), P3 receipt, P3 carry, P3 shot GOAL.
 *   SCA and GCA: the last two team-10 actions, P2's pass and P1's pass. P4's interception is third.
 *   Chain 0.3 to P4, P1, P2, P3. Buildup: P4 and P1; not P2 (only the key pass) or P3 (a carry and the shot).
 * Possession 2 (team 10), two saved shots worth 0.1 + 0.2:
 *   P1 foul won, P2 pass incomplete, P2 pass (key pass), P3 shot, P1 rebound shot.
 *   P3's shot: P2's completed pass and P1's foul won (the incomplete pass is not an action).
 *   P1's rebound: P3's shot and P2's pass again.
 *   Chain 0.3 to P1, P2, P3. Buildup: P1 (foul won), P2 (the incomplete pass); not P3, who only shot.
 * Possession 3 (team 10), a penalty goal: P2 foul won, P1 penalty.
 *   SCA and GCA for P2. No chain: penalties are left out of xG chain.
 */
const cfg = { ...defaultPlayerMetricConfig(), minMinutesLeague: 10 };

const ev = (
  id: number,
  player: number,
  type: string,
  possession: number,
  extra: Partial<Ev> = {},
): Ev => ({
  id,
  player,
  type,
  possession,
  team: player === 5 ? 20 : 10,
  ...extra,
});

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: [1, 2, 3, 4]
      .map((player) => ({
        player,
        match: 1,
        team: 10,
        minutes: 90,
        spells: [['DM_CM', 90]] as [string, number][],
      }))
      .concat([{ player: 5, match: 1, team: 20, minutes: 90, spells: [['CB', 90]] }]),
  });
  await addEvents(duck, [
    ev(1, 4, 'Interception', 1, { outcome: 'Won' }),
    ev(2, 1, 'Pass', 1, { outcome: 'Complete' }),
    ev(3, 5, 'Duel', 1, { outcome: 'Won' }),
    ev(4, 2, 'Pass', 1, { outcome: 'Complete' }),
    ev(5, 3, 'Ball Receipt*', 1),
    ev(6, 3, 'Carry', 1),
    ev(7, 3, 'Shot', 1, { outcome: 'Goal' }),
    ev(10, 1, 'Foul Won', 2),
    ev(11, 2, 'Pass', 2, { outcome: 'Incomplete' }),
    ev(12, 2, 'Pass', 2, { outcome: 'Complete' }),
    ev(13, 3, 'Shot', 2, { outcome: 'Saved' }),
    ev(14, 1, 'Shot', 2, { outcome: 'Saved' }),
    ev(20, 2, 'Foul Won', 3),
    ev(21, 1, 'Shot', 3, { outcome: 'Goal' }),
  ]);
  await addShots(duck, [
    { id: 7, player: 3, goal: true, xg: 0.3, keyPass: 4 },
    { id: 13, player: 3, xg: 0.1, keyPass: 12 },
    { id: 14, player: 1, xg: 0.2 },
    { id: 21, player: 1, goal: true, penalty: true, xg: 0.78 },
  ]);
  await applyPlayerMetrics(duck.conn, cfg);
});
afterAll(() => duck.close());

const total = async (player: number, id: string): Promise<number | null> =>
  (
    await q<{ total: number | null }>(
      duck,
      `SELECT total FROM player_season_metric WHERE player_id = ${player} AND metric_id = '${id}'`,
    )
  )[0]?.total ?? null;

/** [P1, P2, P3, P4, P5] */
const EXPECT: Record<string, number[]> = {
  // P1: pass in 1, foul won in 2. P2: pass in 1, the pass twice in 2, foul won in 3. P3: shot before the rebound.
  sca: [2, 4, 1, 0, 0],
  // P1: the pass before the goal. P2: the key pass and the foul won for the penalty.
  gca: [1, 2, 0, 0, 0],
  xg_chain: [0.6, 0.6, 0.6, 0.3, 0],
  xg_buildup: [0.6, 0.3, 0, 0.3, 0],
};

describe('shot-creating actions, goal-creating actions, xG chain and xG buildup', () => {
  for (const [id, want] of Object.entries(EXPECT)) {
    it(`${id} matches the hand count`, async () => {
      for (const [i, v] of want.entries()) {
        expect(await total(i + 1, id), `P${i + 1}`).toBeCloseTo(v, 9);
      }
    });
  }

  it('never credits the defending team inside the attacking team possession', async () => {
    expect(await total(5, 'sca')).toBe(0);
    expect(await total(5, 'xg_chain')).toBe(0);
  });

  it('writes per-match rows that add up to the season totals', async () => {
    const r = await q<{ metric_id: string; total: number }>(
      duck,
      `SELECT metric_id, sum(total) AS total FROM player_match_metric
       WHERE player_id = 2 AND metric_id IN ('sca', 'gca', 'xg_chain', 'xg_buildup')
       GROUP BY metric_id ORDER BY metric_id`,
    );
    expect(r.map((x) => [x.metric_id, Number(x.total.toFixed(9))])).toEqual([
      ['gca', 2],
      ['sca', 4],
      ['xg_buildup', 0.3],
      ['xg_chain', 0.6],
    ]);
  });
});
