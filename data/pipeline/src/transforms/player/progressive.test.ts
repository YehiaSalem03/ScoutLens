import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * Wyscout progressive rule in yards (30 m = 32.808 yd, 15 m = 16.404 yd, 10 m = 10.936 yd),
 * measured as the gain in distance to the goal centre (120, 40). Each case is its own
 * player so the per-player total is the per-event verdict.
 */
type Case = { name: string; events: Omit<Ev, 'id' | 'player'>[]; passes: number; carries: number };
const pass = (x: number, y: number, ex: number, ey: number, extra: Partial<Ev> = {}) => ({
  type: 'Pass',
  outcome: 'Complete',
  x,
  y,
  endX: ex,
  endY: ey,
  ...extra,
});
const carry = (x: number, y: number, ex: number, ey: number) => ({
  type: 'Carry',
  x,
  y,
  endX: ex,
  endY: ey,
});

const CASES: Case[] = [
  {
    name: 'own half to own half, 35 yd gain',
    events: [pass(10, 40, 45, 40)],
    passes: 1,
    carries: 0,
  },
  {
    name: 'own half, exactly 30 yd: below 30 m (32.8 yd), so no',
    events: [pass(10, 40, 40, 40)],
    passes: 0,
    carries: 0,
  },
  { name: 'crossing halves, 20 yd gain', events: [pass(40, 40, 60, 40)], passes: 1, carries: 0 },
  {
    name: 'crossing halves, 12 yd gain: below 15 m',
    events: [pass(50, 40, 62, 40)],
    passes: 0,
    carries: 0,
  },
  { name: 'opponent half, 12 yd gain', events: [pass(70, 40, 82, 40)], passes: 1, carries: 0 },
  {
    name: 'opponent half, exactly 10 yd: below 10 m (10.9 yd), so no',
    events: [pass(70, 40, 80, 40)],
    passes: 0,
    carries: 0,
  },
  {
    name: 'an incomplete pass never counts',
    events: [pass(40, 40, 60, 40, { outcome: 'Incomplete' })],
    passes: 0,
    carries: 0,
  },
  {
    name: 'a throw-in (first pass of a throw-in possession) is excluded',
    events: [pass(50, 0, 80, 0, { pattern: 'From Throw In', possession: 777 })],
    passes: 0,
    carries: 0,
  },
  {
    name: 'a pass later in a throw-in possession still counts',
    events: [
      pass(50, 0, 51, 0, { pattern: 'From Throw In', possession: 778 }),
      pass(40, 40, 60, 40, { pattern: 'From Throw In', possession: 778 }),
    ],
    passes: 1,
    carries: 0,
  },
  {
    name: 'a backward pass from the opponent half',
    events: [pass(80, 40, 40, 40)],
    passes: 0,
    carries: 0,
  },
  {
    name: 'a pass without an end location does not crash and does not count',
    events: [pass(40, 40, 60, 40, { endX: null, endY: null })],
    passes: 0,
    carries: 0,
  },
  { name: 'own-half carry, 35 yd gain', events: [carry(10, 40, 45, 40)], passes: 0, carries: 1 },
  {
    name: 'opponent-half carry, 12 yd gain',
    events: [carry(70, 40, 82, 40)],
    passes: 0,
    carries: 1,
  },
  { name: 'short carry', events: [carry(70, 40, 75, 40)], passes: 0, carries: 0 },
  {
    name: 'a diagonal move is measured to the goal centre, not along x',
    // (80,0) to (80,40): x does not change but the distance to (120,40) falls from 56.6 to 40 = 16.6 yd gain.
    events: [carry(80, 0, 80, 40)],
    passes: 0,
    carries: 1,
  },
];

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: CASES.map((_, i) => ({
      player: i + 1,
      match: 1,
      minutes: 90,
      spells: [['AM_W', 90]],
    })),
  });
  let id = 1;
  await addEvents(
    duck,
    CASES.flatMap((c, i) => c.events.map((e) => ({ ...e, id: id++, player: i + 1 }))),
  );
  await applyPlayerMetrics(duck.conn, { ...defaultPlayerMetricConfig(), minMinutesLeague: 10 });
});
afterAll(() => duck.close());

describe('progressive passes and carries (Wyscout, yards)', () => {
  it.each(CASES.map((c, i) => [c.name, i + 1, c] as const))('%s', async (_name, player, c) => {
    const r = await q<{ metric_id: string; total: number }>(
      duck,
      `SELECT metric_id, total FROM player_season_metric
       WHERE player_id = ${player} AND metric_id IN ('progressive_passes', 'progressive_carries')`,
    );
    const by = Object.fromEntries(r.map((x) => [x.metric_id, x.total]));
    expect(by['progressive_passes']).toBe(c.passes);
    expect(by['progressive_carries']).toBe(c.carries);
  });
});

describe('events.is_progressive', () => {
  it.each(CASES.map((c, i) => [c.name, i + 1, c] as const))(
    'matches the season metric: %s',
    async (_name, player, c) => {
      const [r] = await q<{ passes: number; carries: number }>(
        duck,
        `SELECT count(*) FILTER (WHERE type = 'Pass' AND is_progressive)::INTEGER AS passes,
                count(*) FILTER (WHERE type = 'Carry' AND is_progressive)::INTEGER AS carries
         FROM events WHERE player_id = ${player}`,
      );
      expect(Number(r?.passes)).toBe(c.passes);
      expect(Number(r?.carries)).toBe(c.carries);
    },
  );
  it('is FALSE, not NULL, on a Pass or Carry that is not progressive, and NULL on other types', async () => {
    const [r] = await q<{ unset: number; other: number }>(
      duck,
      `SELECT count(*) FILTER (WHERE type IN ('Pass', 'Carry') AND is_progressive IS NULL)::INTEGER AS unset,
              count(*) FILTER (WHERE type NOT IN ('Pass', 'Carry') AND is_progressive IS NOT NULL)::INTEGER AS other
       FROM events`,
    );
    expect(Number(r?.unset)).toBe(0);
    expect(Number(r?.other)).toBe(0);
  });
});
