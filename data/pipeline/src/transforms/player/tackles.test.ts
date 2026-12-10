import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q, uuid } from './test-support.ts';

// `tackles` is the denominator of tackle_win_pct, so that rate is how it is observed.
const cfg = {
  ...defaultPlayerMetricConfig(),
  minMinutesLeague: 10,
  minRateAttempts: { pass_completion_pct: 1, dribble_success_pct: 1, tackle_win_pct: 1 },
};

/** Player 3: a won tackle, a lost tackle and an aerial lost. Player 4: old-style rows with no duel_type. */
let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: [
      { player: 3, match: 1, minutes: 90, spells: [['CB', 90]] },
      { player: 4, match: 1, minutes: 90, spells: [['CB', 90]] },
    ],
  });
  await addEvents(duck, [
    { id: 1, player: 3, type: 'Duel', outcome: 'Won' },
    { id: 2, player: 3, type: 'Duel', outcome: 'Lost In Play' },
    { id: 3, player: 3, type: 'Duel', outcome: null },
    { id: 4, player: 4, type: 'Duel', outcome: 'Won' },
    { id: 5, player: 4, type: 'Duel', outcome: null },
  ]);
  await duck.conn.run(
    `UPDATE events SET duel_type = 'Tackle' WHERE event_id IN ('${uuid(1)}', '${uuid(2)}')`,
  );
  await duck.conn.run(`UPDATE events SET duel_type = 'Aerial Lost' WHERE event_id = '${uuid(3)}'`);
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

describe('tackles use duel_type', () => {
  it('counts Tackle duels and not Aerial Lost', async () => {
    // 1 won of 2 tackles; the aerial lost is not an attempt.
    expect(await total(3, 'tackles_won')).toBe(1);
    expect(await total(3, 'tackle_win_pct')).toBe(50);
  });

  it('falls back to "a Duel with an outcome" where duel_type is NULL', async () => {
    // The outcome-less duel is an aerial under the old rule: 1 won of 1.
    expect(await total(4, 'tackle_win_pct')).toBe(100);
  });
});
