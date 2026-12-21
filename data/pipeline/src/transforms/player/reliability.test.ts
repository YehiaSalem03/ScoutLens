import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { METRICS_CATALOG } from '../../../../../packages/shared/src/metrics-catalog.ts';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, addShots, newDb, q } from './test-support.ts';
import type { Ev, Shot } from './test-support.ts';

/**
 * Six strikers play the same four 90-minute matches. Matches 1 and 3 are one half, 2 and 4
 * the other (odd and even by date), so each half is 180 minutes. All of a player's actions in a
 * half are placed in its first match, which makes every half total a hand-written number.
 */
const cfg = {
  ...defaultPlayerMetricConfig(),
  minMinutesLeague: 10,
  reliability: { minHalfMinutes: 90, targetR: 0.7, minPlayers: 4 },
};

/** np_shots per player: odd half (match 1) and even half (match 2). */
const SHOTS: [number, number][] = [
  [1, 2],
  [2, 1],
  [3, 4],
  [4, 3],
  [5, 6],
  [6, 5],
];

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [1, 2, 3, 4].map((id) => ({ id, date: `2020-01-0${id}` })),
    appearances: [1, 2, 3, 4, 5, 6].flatMap((player) =>
      [1, 2, 3, 4].map((match) => ({
        player,
        match,
        minutes: 90,
        spells: [['ST', 90]] as [string, number][],
      })),
    ),
  });
  let id = 1;
  const shots: Shot[] = [];
  const pressures: Ev[] = [];
  for (const [i, [odd, even]] of SHOTS.entries()) {
    const player = i + 1;
    for (let n = 0; n < odd; n++) shots.push({ id: id++, player, match: 1, xg: 0.1 });
    for (let n = 0; n < even; n++) shots.push({ id: id++, player, match: 2, xg: 0.1 });
    // Pressures run the other way round: the player who presses most in one half least in the other.
    for (let n = 0; n < player; n++)
      pressures.push({ id: id++, player, type: 'Pressure', match: 1 });
    for (let n = 0; n < 7 - player; n++)
      pressures.push({ id: id++, player, type: 'Pressure', match: 2 });
  }
  await addShots(duck, shots);
  await addEvents(duck, pressures);
  await applyPlayerMetrics(duck.conn, cfg);
});
afterAll(() => duck.close());

async function row(metric: string) {
  const [r] = await q<{
    r_half: number | null;
    n_players: number;
    minutes_to_reliable: number | null;
  }>(
    duck,
    `SELECT r_half, n_players, minutes_to_reliable FROM metric_reliability WHERE metric_id = '${metric}'`,
  );
  return r;
}

describe('player_match_metric', () => {
  it('stores each match count with the minutes of that match', async () => {
    const r = await q(
      duck,
      `SELECT minutes, total FROM player_match_metric WHERE player_id = 3 AND metric_id = 'np_shots' ORDER BY match_id`,
    );
    expect(r).toEqual([
      { minutes: 90, total: 3 },
      { minutes: 90, total: 4 },
    ]);
  });
});

describe('metric_reliability', () => {
  it('has one row per catalog metric in the competition-season', async () => {
    const r = await q<{ metric_id: string }>(
      duck,
      'SELECT metric_id FROM metric_reliability ORDER BY metric_id',
    );
    expect(r.map((x) => x.metric_id)).toEqual(METRICS_CATALOG.map((m) => m.id).sort());
  });

  it('correlates the two halves and converts r to minutes with Spearman-Brown', async () => {
    // r between [1..6] and [2,1,4,3,6,5] is 29/35; k = 0.7 (1 - r) / (r 0.3) half-lengths of 180 minutes.
    const r = await row('np_shots');
    expect(r?.n_players).toBe(6);
    expect(r?.r_half).toBeCloseTo(29 / 35, 9);
    expect(r?.minutes_to_reliable).toBeCloseTo(((0.7 * (6 / 35)) / ((29 / 35) * 0.3)) * 180, 6);
  });

  it('keeps the row but has no minutes when r is not above zero', async () => {
    const r = await row('pressures');
    expect(r?.r_half).toBeCloseTo(-1, 9);
    expect(r?.minutes_to_reliable).toBeNull();
  });

  it('has a NULL r when a metric never varies', async () => {
    const r = await row('np_goals');
    expect(r?.r_half).toBeNull();
    expect(r?.minutes_to_reliable).toBeNull();
  });

  it('leaves metrics whose model was not applied, and metrics the group is not ranked on, as NULL rows', async () => {
    expect(await row('xt_added')).toMatchObject({ n_players: 0, r_half: null });
    expect(await row('fouls_committed')).toMatchObject({ n_players: 0, r_half: null });
  });

  // Runs the full player transform twice; about 1.3 s alone, but it passed 5 s when every package's tests ran at once.
  it('reports no correlation when fewer than minPlayers qualify', async () => {
    await applyPlayerMetrics(duck.conn, {
      ...cfg,
      reliability: { ...cfg.reliability, minPlayers: 7 },
    });
    expect((await row('np_shots'))?.r_half).toBeNull();
    await applyPlayerMetrics(duck.conn, cfg);
  }, 20_000);

  it('drops players below minHalfMinutes from the pool', async () => {
    await applyPlayerMetrics(duck.conn, {
      ...cfg,
      reliability: { ...cfg.reliability, minHalfMinutes: 200 },
    });
    expect((await row('np_shots'))?.n_players).toBe(0);
    await applyPlayerMetrics(duck.conn, cfg);
  });

  it('is idempotent', async () => {
    // Rounded: a parallel sum may differ in the last binary digit between runs.
    const all = `SELECT metric_id, round(r_half, 9) AS r, n_players, round(minutes_to_reliable, 6) AS mtr
                 FROM metric_reliability ORDER BY metric_id`;
    const before = await q(duck, all);
    await applyPlayerMetrics(duck.conn, cfg);
    expect(await q(duck, all)).toEqual(before);
  });
});
