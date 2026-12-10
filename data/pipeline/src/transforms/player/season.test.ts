import { afterAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { METRICS_CATALOG } from '../../../../../packages/shared/src/metrics-catalog.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q } from './test-support.ts';
import type { Fixture } from './test-support.ts';

const open: Duck[] = [];
afterAll(() => open.forEach((d) => d.close()));

async function build(f: Fixture, events = false): Promise<Duck> {
  const duck = await newDb();
  open.push(duck);
  await addCompetition(duck, f);
  if (events)
    await addEvents(
      duck,
      [1, 2].map((i) => ({ id: i, player: 1, type: 'Ball Recovery' })),
    );
  return duck;
}

describe('position group and minutes', () => {
  const f: Fixture = {
    matches: [
      { id: 1, date: '2020-01-01' },
      { id: 2, date: '2020-01-08' },
    ],
    appearances: [
      // Listed FB first in match 1, but AM_W has more minutes overall (80 vs 60): mode, not first (trap 5).
      {
        player: 3,
        match: 1,
        minutes: 90,
        spells: [
          ['FB', 60],
          ['AM_W', 30],
        ],
      },
      { player: 3, match: 2, minutes: 50, spells: [['AM_W', 50]] },
      // Exact tie: the group first seen in match order wins, deterministically.
      { player: 4, match: 1, minutes: 45, spells: [['CB', 45]] },
      { player: 4, match: 2, minutes: 45, spells: [['FB', 45]] },
      // Moved clubs mid-season: one row per team, one season group, metrics once.
      { player: 5, match: 1, team: 10, minutes: 90, spells: [['ST', 90]] },
      { player: 5, match: 2, team: 20, minutes: 90, spells: [['ST', 90]] },
      // NULL and zero minutes never reach player_season.
      { player: 6, match: 1, minutes: null, spells: [['ST', 0]] },
      { player: 7, match: 1, minutes: 0, spells: [['ST', 0]] },
      // Appeared but no position spell resolved to a group.
      { player: 8, match: 1, minutes: 90 },
    ],
  };

  it('uses the mode by minutes, breaks ties by first appearance, and skips players without minutes', async () => {
    const duck = await build(f);
    await applyPlayerMetrics(duck.conn, defaultPlayerMetricConfig());
    const r = await q<{
      player_id: number;
      team_id: number;
      minutes: number;
      matches: number;
      position_group: string | null;
    }>(
      duck,
      'SELECT player_id, team_id, minutes, matches, position_group FROM player_season ORDER BY player_id, team_id',
    );
    expect(r).toEqual([
      { player_id: 3, team_id: 10, minutes: 140, matches: 2, position_group: 'AM_W' },
      { player_id: 4, team_id: 10, minutes: 90, matches: 2, position_group: 'CB' },
      { player_id: 5, team_id: 10, minutes: 90, matches: 1, position_group: 'ST' },
      { player_id: 5, team_id: 20, minutes: 90, matches: 1, position_group: 'ST' },
      { player_id: 8, team_id: 10, minutes: 90, matches: 1, position_group: null },
    ]);
  });

  it('writes one metric row per catalog metric per player, however many teams', async () => {
    const duck = await build(f);
    await applyPlayerMetrics(duck.conn, defaultPlayerMetricConfig());
    const [r] = await q<{ n: number }>(
      duck,
      'SELECT count(*)::INTEGER AS n FROM player_season_metric WHERE player_id = 5',
    );
    expect(r?.n).toBe(METRICS_CATALOG.length);
  });

  it('a player with no position group is ranked nowhere', async () => {
    const duck = await build(f);
    await applyPlayerMetrics(duck.conn, {
      ...defaultPlayerMetricConfig(),
      minMinutesLeague: 10,
      minPoolSize: 1,
    });
    const r = await q<{ percentile: number | null; pool_size: number }>(
      duck,
      `SELECT percentile, pool_size FROM player_season_metric WHERE player_id = 8 AND metric_id = 'np_goals'`,
    );
    expect(r).toEqual([{ percentile: null, pool_size: 0 }]);
  });
});

describe('age', () => {
  it('is measured at the first match of the season, NULL when the birth date is unknown', async () => {
    const duck = await build({
      matches: [
        { id: 1, date: '2020-01-01' },
        { id: 2, date: '2020-06-01' },
      ],
      appearances: [
        { player: 1, match: 2, minutes: 90, spells: [['ST', 90]], birth: '2000-01-01' },
        { player: 2, match: 1, minutes: 90, spells: [['ST', 90]] },
      ],
    });
    await applyPlayerMetrics(duck.conn, defaultPlayerMetricConfig());
    const r = await q<{ player_id: number; age_at_start: number | null }>(
      duck,
      'SELECT player_id, age_at_start FROM player_season ORDER BY player_id',
    );
    // 2000-01-01 to 2020-01-01 is 7305 days (five leap days): exactly 20.0 years of 365.25 days.
    expect(r[0]?.age_at_start).toBeCloseTo(20, 9);
    expect(r[1]?.age_at_start).toBeNull();
  });
});

describe('per-90 eligibility', () => {
  const two: Fixture = {
    matches: [
      { id: 1, date: '2020-01-01' },
      { id: 2, date: '2020-01-08' },
    ],
    appearances: [
      { player: 1, match: 1, minutes: 90, spells: [['DM_CM', 90]] },
      { player: 1, match: 2, minutes: 90, spells: [['DM_CM', 90]] },
    ],
  };

  it('below the league threshold the total is kept but per-90 and percentile are NULL', async () => {
    const duck = await build(two, true);
    await applyPlayerMetrics(duck.conn, defaultPlayerMetricConfig());
    const r = await q(
      duck,
      `SELECT total, per90, percentile FROM player_season_metric WHERE metric_id = 'ball_recoveries'`,
    );
    expect(r).toEqual([{ total: 2, per90: null, percentile: null }]);
  });

  it('at the threshold per-90 is total x 90 / minutes', async () => {
    const duck = await build(two, true);
    await applyPlayerMetrics(duck.conn, { ...defaultPlayerMetricConfig(), minMinutesLeague: 180 });
    const r = await q(
      duck,
      `SELECT total, per90 FROM player_season_metric WHERE metric_id = 'ball_recoveries'`,
    );
    expect(r).toEqual([{ total: 2, per90: 1 }]);
  });

  it('a tournament uses the lower bar (270)', async () => {
    const f: Fixture = {
      kind: 'tournament',
      matches: [1, 2, 3].map((i) => ({ id: i, date: `2020-01-0${i}` })),
      appearances: [1, 2, 3].map((m) => ({
        player: 1,
        match: m,
        minutes: 90,
        spells: [['DM_CM', 90]] as [string, number][],
      })),
    };
    const duck = await build(f, true);
    await applyPlayerMetrics(duck.conn, defaultPlayerMetricConfig());
    const r = await q(
      duck,
      `SELECT total, per90 FROM player_season_metric WHERE metric_id = 'ball_recoveries'`,
    );
    expect(r).toEqual([{ total: 2, per90: 2 / 3 }]);
  });
});
