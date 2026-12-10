import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { vectorMetricIds } from '../../../../../packages/shared/src/metrics-catalog.ts';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, addShots, newDb, q } from './test-support.ts';
import type { Ev, Shot } from './test-support.ts';

/**
 * A 5-player ST pool at 900 minutes each (per-90 = count / 10). Non-penalty goals
 * [0,1,1,2,5] and miscontrols [0,1,1,2,5]; player 6 is under the minutes bar, player 7 is a
 * CB, player 8 has no position group.
 */
const COUNTS = [0, 1, 1, 2, 5];
let duck: Duck;
const open: Duck[] = [];

async function pool(opts: { xg: number | null }): Promise<Duck> {
  const d = await newDb();
  open.push(d);
  await addCompetition(d, {
    matches: [{ id: 1, date: '2020-01-01' }],
    appearances: [
      ...COUNTS.map((_, i) => ({
        player: i + 1,
        match: 1,
        minutes: 900,
        spells: [['ST', 900]] as [string, number][],
      })),
      { player: 6, match: 1, minutes: 100, spells: [['ST', 100]] },
      { player: 7, match: 1, minutes: 900, spells: [['CB', 900]] },
      { player: 8, match: 1, minutes: 900 },
    ],
  });
  let shotId = 100;
  let evId = 1;
  const shots: Shot[] = [];
  const events: Ev[] = [];
  COUNTS.forEach((n, i) => {
    for (let k = 0; k < n; k++) {
      shots.push({ id: shotId++, player: i + 1, goal: true, xg: opts.xg });
      events.push({ id: evId++, player: i + 1, type: 'Miscontrol' });
    }
  });
  // The under-the-bar player has more goals than anyone: he must not enter the pool.
  for (let k = 0; k < 9; k++) shots.push({ id: shotId++, player: 6, goal: true, xg: opts.xg });
  await addShots(d, shots);
  await addEvents(d, events);
  return d;
}

beforeAll(async () => {
  duck = await pool({ xg: 0.1 });
  await applyPlayerMetrics(duck.conn, { ...defaultPlayerMetricConfig(), minPoolSize: 5 });
});
afterAll(() => {
  duck.close();
  open.forEach((d) => d.close());
});

async function pct(d: Duck, player: number, metric: string) {
  const [r] = await q<{ percentile: number | null; pool_size: number; per90: number | null }>(
    d,
    `SELECT percentile, pool_size, per90 FROM player_season_metric WHERE player_id = ${player} AND metric_id = '${metric}'`,
  );
  return r;
}

describe('percentile = (below + 0.5 x ties) / n x 100', () => {
  it('ranks a 5-player pool with ties (goals 0,1,1,2,5)', async () => {
    const got = await Promise.all([1, 2, 3, 4, 5].map((p) => pct(duck, p, 'np_goals')));
    // value 0: (0 + .5)/5 = 10; the two 1s: (1 + 1)/5 = 40; 2: (3 + .5)/5 = 70; 5: (4 + .5)/5 = 90.
    expect(got.map((r) => r?.percentile)).toEqual([10, 40, 40, 70, 90]);
    expect(got.every((r) => r?.pool_size === 5)).toBe(true);
  });

  it('a lower-is-better metric ranks fewest first, so high still means good', async () => {
    const got = await Promise.all([1, 2, 3, 4, 5].map((p) => pct(duck, p, 'miscontrols')));
    // 5 miscontrols is worst: (0 + .5)/5 = 10; 0 is best: (4 + .5)/5 = 90; the two 1s: (2 + 1)/5 = 60.
    expect(got.map((r) => r?.percentile)).toEqual([90, 60, 60, 30, 10]);
  });

  it('keeps a player under the minutes bar out of the pool and unranked', async () => {
    const r = await pct(duck, 6, 'np_goals');
    expect(r).toEqual({ percentile: null, pool_size: 5, per90: null });
  });

  it('does not rank a metric the position group is not ranked for', async () => {
    // Pool size 1 would otherwise rank the lone CB: only applicability can leave np_goals NULL.
    const d = await pool({ xg: 0.1 });
    await applyPlayerMetrics(d.conn, { ...defaultPlayerMetricConfig(), minPoolSize: 1 });
    expect((await pct(d, 7, 'np_goals'))?.percentile).toBeNull();
    expect((await pct(d, 7, 'clearances'))?.percentile).toBe(50);
  });

  it('a pool below minPoolSize gets NULL percentiles but keeps its per-90', async () => {
    const d = await pool({ xg: 0.1 });
    await applyPlayerMetrics(d.conn, defaultPlayerMetricConfig());
    const r = await pct(d, 5, 'np_goals');
    expect(r).toEqual({ percentile: null, pool_size: 5, per90: 0.5 });
  });
});

describe('player_vector', () => {
  it('z-scores per-90 values pooled over the position group, in catalog dimension order', async () => {
    const dims = vectorMetricIds('ST', { xg: true, xt: false });
    const goalsAt = dims.indexOf('np_goals');
    const r = await q<{ player_id: number; z: number[] }>(
      duck,
      `SELECT player_id, z FROM player_vector WHERE position_group = 'ST' ORDER BY player_id`,
    );
    // Only the five eligible ST players have a vector (not the 100-minute one, the CB, or the group-less player).
    expect(r.map((x) => x.player_id)).toEqual([1, 2, 3, 4, 5]);
    expect(r.every((x) => x.z.length === dims.length)).toBe(true);
    // per-90 goals = [0, .1, .1, .2, .5]: mean .18, squared deviations sum to .148, population sd sqrt(.148 / 5).
    const sd = Math.sqrt(0.0296);
    r.forEach((x, i) => expect(x.z[goalsAt]).toBeCloseTo(((COUNTS[i] ?? 0) / 10 - 0.18) / sd, 9));
    // box_touches is 0 for everyone: zero variance gives 0, never NaN.
    expect(r[0]?.z[dims.indexOf('box_touches')]).toBe(0);
  });
});

describe('models not applied', () => {
  it('xG-based metrics are NULL (not 0) and drop out of the vector when shots.xg is empty', async () => {
    const d = await pool({ xg: null });
    await applyPlayerMetrics(d.conn, { ...defaultPlayerMetricConfig(), minPoolSize: 5 });
    const [r] = await q<{ total: number | null; per90: number | null }>(
      d,
      `SELECT total, per90 FROM player_season_metric WHERE player_id = 5 AND metric_id IN ('npxg')`,
    );
    expect(r).toEqual({ total: null, per90: null });
    const [v] = await q<{ n: number }>(
      d,
      `SELECT len(z)::INTEGER AS n FROM player_vector WHERE player_id = 5`,
    );
    expect(v?.n).toBe(vectorMetricIds('ST', { xg: false, xt: false }).length);
  });
});
