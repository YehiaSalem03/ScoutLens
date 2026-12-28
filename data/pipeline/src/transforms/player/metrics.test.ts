import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  METRICS_CATALOG,
  SUPPORT_COUNT_IDS,
} from '../../../../../packages/shared/src/metrics-catalog.ts';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { COUNT_SQL } from './sql.ts';
import { addCompetition, addEvents, addShots, newDb, q, uuid } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * One 90-minute match. Players: 1 = ST (45 min, so per-90 is x2), 2 = AM_W, 3 = CB, 4 = GK.
 * Every number in EXPECT is counted by hand from the events below.
 */
const cfg = {
  ...defaultPlayerMetricConfig(),
  minMinutesLeague: 10,
  minRateAttempts: {
    pass_completion_pct: 1,
    pass_completion_under_pressure_pct: 1,
    dribble_success_pct: 1,
    tackle_win_pct: 1,
    aerial_win_pct: 1,
    possession_share: 1,
    counterpress_pct: 1,
    cross_accuracy_pct: 1,
  },
};

/** Every event here is team 10's, so its share of the passes is 100% and the factor is 2 / (1 + e^-5). */
const F100 = 2 / (1 + Math.exp(-5));

const P1: Ev[] = [
  {
    id: 1,
    player: 1,
    type: 'Pass',
    outcome: 'Complete',
    x: 30,
    y: 40,
    endX: 70,
    endY: 40,
    xt: 0.05,
  },
  { id: 2, player: 1, type: 'Pass', outcome: 'Complete', x: 10, y: 40, endX: 30, endY: 40 },
  {
    id: 3,
    player: 1,
    type: 'Pass',
    outcome: 'Complete',
    x: 10,
    y: 40,
    endX: 45,
    endY: 40,
    xt: 0.02,
  },
  {
    id: 4,
    player: 1,
    type: 'Pass',
    outcome: 'Incomplete',
    x: 30,
    y: 40,
    endX: 70,
    endY: 40,
    underPressure: true,
  },
  {
    id: 5,
    player: 1,
    type: 'Pass',
    outcome: 'Complete',
    x: 50,
    y: 0,
    endX: 80,
    endY: 0,
    possession: 900,
    pattern: 'From Throw In',
    passType: 'Throw-in',
  },
  {
    id: 6,
    player: 1,
    type: 'Pass',
    outcome: 'Complete',
    x: 70,
    y: 40,
    endX: 85,
    endY: 40,
    underPressure: true,
  },
  { id: 7, player: 1, type: 'Pass', outcome: 'Complete', x: 70, y: 40, endX: 78, endY: 40 },
  {
    id: 8,
    player: 1,
    type: 'Pass',
    outcome: 'Complete',
    x: 30,
    y: 40,
    endX: 70,
    endY: 40,
    possession: 900,
    pattern: 'From Throw In',
  },
  { id: 9, player: 1, type: 'Carry', x: 30, y: 40, endX: 70, endY: 40, xt: 0.03 },
  { id: 10, player: 1, type: 'Carry', x: 62, y: 40, endX: 70, endY: 40 },
  // A headed goal that won an aerial duel.
  { id: 11, player: 1, type: 'Shot', outcome: 'Goal', x: 110, y: 40, aerialWon: true },
  { id: 12, player: 1, type: 'Shot', outcome: 'Saved', x: 103, y: 20 },
  { id: 13, player: 1, type: 'Shot', outcome: 'Off T', x: 110, y: 70 },
  { id: 14, player: 1, type: 'Ball Receipt*', x: 110, y: 40 },
];
const P2: Ev[] = [
  {
    id: 31,
    player: 2,
    type: 'Pass',
    outcome: 'Complete',
    x: 60,
    y: 40,
    endX: 65,
    endY: 40,
    underPressure: true,
  },
  { id: 32, player: 2, type: 'Pass', outcome: 'Complete', x: 60, y: 30, endX: 62, endY: 30 },
];
const simple = (start: number, type: string, n: number, extra: Partial<Ev> = {}): Ev[] =>
  Array.from({ length: n }, (_, i) => ({ id: start + i, player: 3, type, ...extra }));
const P3: Ev[] = [
  { id: 41, player: 3, type: 'Duel', outcome: 'Won' },
  { id: 42, player: 3, type: 'Duel', outcome: 'Success In Play' },
  { id: 43, player: 3, type: 'Duel', outcome: 'Lost In Play' },
  // An aerial lost has no outcome, so it is not a tackle under either rule.
  { id: 44, player: 3, type: 'Duel', outcome: null, duelType: 'Aerial Lost' },
  { id: 45, player: 3, type: 'Interception', outcome: 'Won' },
  { id: 46, player: 3, type: 'Interception', outcome: 'Lost In Play' },
  ...simple(47, 'Block', 2),
  // Two headed clearances that won the duel (49, 50) and one on the ground (51).
  { id: 49, player: 3, type: 'Clearance', x: 120, y: 80, aerialWon: true },
  { id: 50, player: 3, type: 'Clearance', aerialWon: true },
  { id: 51, player: 3, type: 'Clearance', aerialWon: false },
  ...simple(52, 'Ball Recovery', 1),
  // One of the four pressures came straight after the ball was lost.
  ...simple(53, 'Pressure', 1, { counterpress: true }),
  ...simple(54, 'Pressure', 3),
  ...simple(57, 'Foul Committed', 2),
  ...simple(59, 'Foul Won', 1),
  ...simple(60, 'Dispossessed', 1),
  // A won header that went astray still won the duel.
  { id: 61, player: 3, type: 'Miscontrol', aerialWon: true },
  { id: 62, player: 3, type: 'Miscontrol', aerialWon: false },
  ...simple(63, 'Dribbled Past', 1),
  { id: 64, player: 3, type: 'Dribble', outcome: 'Complete' },
  { id: 65, player: 3, type: 'Dribble', outcome: 'Incomplete' },
];
const P4: Ev[] = simple(71, 'Goal Keeper', 3).map((e) => ({ ...e, player: 4 }));

/** [P1, P2, P3, P4] totals; rate metrics are percentages, null where there are no attempts. */
const EXPECT: Record<string, [number | null, number | null, number | null, number | null]> = {
  np_goals: [1, 0, 0, 0],
  np_shots: [3, 0, 0, 0],
  npxg: [0.55, 0, 0, 0],
  xa: [0, 0.5, 0, 0],
  key_passes: [0, 2, 0, 0],
  assists: [0, 1, 0, 0],
  box_touches: [2, 0, 0, 0],
  dribbles_completed: [0, 0, 1, 0],
  dribble_success_pct: [null, null, 50, null],
  progressive_passes: [4, 0, 0, 0],
  progressive_carries: [1, 0, 0, 0],
  pass_completion_pct: [87.5, 100, null, null],
  // P1: 2 pressured passes (ids 4, 6), one complete. P2: one, complete. Others have none.
  pass_completion_under_pressure_pct: [50, 100, null, null],
  xt_added: [0.1, 0, 0, 0],
  // action_value rows seeded below: P1 pass 0.05 and carry 0.1; P3 take-on 0.2 and interception 0.3.
  vaep: [0.15, 0, 0.5, 0],
  vaep_pass: [0.05, 0, 0, 0],
  vaep_carry: [0.1, 0, 0, 0],
  vaep_dribble: [0, 0, 0.2, 0],
  vaep_shot: [0, 0, 0, 0],
  vaep_defend: [0, 0, 0.3, 0],
  tackles_won: [0, 0, 2, 0],
  tackle_win_pct: [null, null, (2 / 3) * 100, null],
  interceptions: [0, 0, 1, 0],
  blocks: [0, 0, 2, 0],
  clearances: [0, 0, 3, 0],
  ball_recoveries: [0, 0, 1, 0],
  pressures: [0, 0, 4, 0],
  fouls_committed: [0, 0, 2, 0],
  fouls_won: [0, 0, 1, 0],
  dispossessed: [0, 0, 1, 0],
  miscontrols: [0, 0, 2, 0],
  dribbled_past: [0, 0, 1, 0],
  gk_actions: [0, 0, 0, 3],
  // P1 won one header (the goal). P3 won three (clearances 49, 50, miscontrol 61) and lost one (duel 44).
  aerials_won: [1, 0, 3, 0],
  aerials_lost: [0, 0, 1, 0],
  aerial_win_pct: [100, null, 75, null],
  // possession.test.ts checks the minutes weighting; here the factor is the same for everyone.
  tackles_won_padj: [0, 0, 2 * F100, 0],
  interceptions_padj: [0, 0, F100, 0],
  possession_share: [100, 100, 100, 100],
  // Every event here is its own possession, so no shot has an action before it: creation.test.ts
  // places the possessions by hand.
  sca: [0, 0, 0, 0],
  gca: [0, 0, 0, 0],
  xg_chain: [0, 0, 0, 0],
  xg_buildup: [0, 0, 0, 0],
  counterpressures: [0, 0, 1, 0],
  counterpress_pct: [null, null, 25, null],
  // No pass here carries a cross, cut-back or switch flag, and none ends in the box.
  crosses: [0, 0, 0, 0],
  cross_accuracy_pct: [null, null, null, null],
  cut_backs: [0, 0, 0, 0],
  switches: [0, 0, 0, 0],
  passes_into_box: [0, 0, 0, 0],
  // P1's pass 6 goes from x 70 to 85. Pass 5 (50 to 80) is the throw-in, so it does not count.
  passes_into_final_third: [1, 0, 0, 0],
  // P1's shots 21 and 22 are on target with xGOT 0.5 and 0.3 against xG 0.4 and 0.1: (0.1) + (0.2).
  shot_placement: [0.3, 0, 0, 0],
  // GK 4 faced both (the penalty has no xGOT): (0.5 - goal) + (0.3 - no goal) = -0.5 + 0.3.
  gk_goals_prevented: [0, 0, 0, -0.2],
};
const MINUTES = [45, 90, 90, 90];

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: [
      { player: 1, match: 1, minutes: 45, spells: [['ST', 45]] },
      { player: 2, match: 1, minutes: 90, spells: [['AM_W', 90]] },
      { player: 3, match: 1, minutes: 90, spells: [['CB', 90]] },
      { player: 4, match: 1, minutes: 90, spells: [['GK', 90]] },
    ],
  });
  await addEvents(duck, [...P1, ...P2, ...P3, ...P4]);
  await addShots(duck, [
    { id: 21, player: 1, goal: true, xg: 0.4, xgot: 0.5, gk: 4, keyPass: 31 },
    { id: 22, player: 1, xg: 0.1, xgot: 0.3, gk: 4, keyPass: 32 },
    { id: 23, player: 1, goal: true, penalty: true, xg: 0.78 },
    { id: 24, player: 1, xg: 0.05 },
  ]);
  const value = (
    event: number,
    player: number,
    type: string,
    group: string,
    vaep: number,
  ): string =>
    `('${uuid(event)}', 1, ${player}, 1, '${type}', '${group}', 0.1, 0.01, ${vaep}, 0, ${vaep})`;
  await duck.conn.run(
    `INSERT INTO action_value VALUES ${[
      value(7, 1, 'pass', 'pass', 0.05),
      value(9, 1, 'carry', 'carry', 0.1),
      value(64, 3, 'take_on', 'dribble', 0.2),
      value(45, 3, 'interception', 'defend', 0.3),
    ].join(', ')}`,
  );
  await applyPlayerMetrics(duck.conn, cfg);
});
afterAll(() => duck.close());

async function metric(player: number, id: string) {
  const [r] = await q<{ total: number | null; per90: number | null }>(
    duck,
    `SELECT total, per90 FROM player_season_metric WHERE player_id = ${player} AND metric_id = '${id}'`,
  );
  return r;
}

describe('every catalog metric has a hand-computed expectation', () => {
  it('EXPECT covers exactly the published count metrics', () => {
    expect(Object.keys(EXPECT).sort()).toEqual(METRICS_CATALOG.map((m) => m.id).sort());
  });

  it('every catalog and support metric has SQL', () => {
    for (const id of [
      ...METRICS_CATALOG.filter((m) => m.kind === 'per90').map((m) => m.id),
      ...SUPPORT_COUNT_IDS,
    ])
      expect(COUNT_SQL[id], id).toBeDefined();
  });

  for (const m of METRICS_CATALOG) {
    it(`${m.id}: totals and per-90 match the hand count`, async () => {
      const expected = EXPECT[m.id];
      expect(expected).toBeDefined();
      for (const [i, want] of (expected ?? []).entries()) {
        const got = await metric(i + 1, m.id);
        if (m.kind === 'rate') {
          if (want === null) expect(got?.total, `P${i + 1}`).toBeNull();
          else expect(got?.total, `P${i + 1}`).toBeCloseTo(want, 9);
          expect(got?.per90, 'rates have no per-90').toBeNull();
        } else {
          expect(got?.total, `P${i + 1} total`).toBeCloseTo(want ?? 0, 9);
          expect(got?.per90, `P${i + 1} per90`).toBeCloseTo(
            ((want ?? 0) * 90) / (MINUTES[i] ?? 90),
            9,
          );
        }
      }
    });
  }
});

describe('player_season and heatmap_bins', () => {
  it('writes one row per player-team with minutes and matches', async () => {
    const r = await q<{ player_id: number; minutes: number; matches: number }>(
      duck,
      'SELECT player_id, minutes, matches FROM player_season ORDER BY player_id',
    );
    expect(r).toEqual([
      { player_id: 1, minutes: 45, matches: 1 },
      { player_id: 2, minutes: 90, matches: 1 },
      { player_id: 3, minutes: 90, matches: 1 },
      { player_id: 4, minutes: 90, matches: 1 },
    ]);
  });

  it('bins touches on the 24 x 16 grid and leaves receipts and carries out', async () => {
    const r = await q<{ bx: number; by: number; touches: number }>(
      duck,
      `SELECT bx, "by", touches FROM heatmap_bins WHERE player_id = 1 ORDER BY bx, "by"`,
    );
    expect(r).toEqual([
      { bx: 2, by: 8, touches: 2 },
      { bx: 6, by: 8, touches: 3 },
      { bx: 10, by: 0, touches: 1 },
      { bx: 14, by: 8, touches: 2 },
      { bx: 20, by: 4, touches: 1 },
      { bx: 22, by: 8, touches: 1 },
      { bx: 22, by: 14, touches: 1 },
    ]);
  });

  it('clamps the far corner into the last bin instead of bin 24 / 16', async () => {
    const r = await q(duck, `SELECT bx, "by", touches FROM heatmap_bins WHERE player_id = 3`);
    expect(r).toEqual([{ bx: 23, by: 15, touches: 1 }]);
  });
});

describe('re-running', () => {
  it('is idempotent: the same counts the second time', async () => {
    const before = await q(duck, 'SELECT count(*) AS n FROM player_season_metric');
    await applyPlayerMetrics(duck.conn, cfg);
    expect(await q(duck, 'SELECT count(*) AS n FROM player_season_metric')).toEqual(before);
  });
});
