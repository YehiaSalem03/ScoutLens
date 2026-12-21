import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * Two matches between teams 10 and 20. Team 10 has 3 of the 4 counted passes in match 1 (75%) and
 * 1 of 4 in match 2 (25%), so its season average is 50% and the adjustment would be 1. Player 5
 * (team 10) plays 90 minutes of match 1 and 30 of match 2: weighted by minutes, the share is
 * (90 x 75 + 30 x 25) / 120 = 62.5%, factor 2 / (1 + e^(-0.1 x 12.5)). Player 6 (team 20) plays all
 * 180 minutes: (90 x 25 + 90 x 75) / 180 = 50%, factor 1.
 */
const cfg = { ...defaultPlayerMetricConfig(), minMinutesLeague: 10 };
const F5 = 2 / (1 + Math.exp(-0.1 * 12.5));

const passes = (start: number, match: number, team: number, n: number): Ev[] =>
  Array.from({ length: n }, (_, i) => ({
    id: start + i,
    player: null,
    match,
    team,
    type: 'Pass',
    outcome: 'Complete',
  }));

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [
      { id: 1, date: '2020-01-01' },
      { id: 2, date: '2020-01-08' },
    ],
    appearances: [
      { player: 5, match: 1, team: 10, minutes: 90, spells: [['CB', 90]] },
      { player: 5, match: 2, team: 10, minutes: 30, spells: [['CB', 30]] },
      { player: 6, match: 1, team: 20, minutes: 90, spells: [['CB', 90]] },
      { player: 6, match: 2, team: 20, minutes: 90, spells: [['CB', 90]] },
    ],
  });
  await addEvents(duck, [
    ...passes(100, 1, 10, 3),
    ...passes(110, 1, 20, 1),
    ...passes(120, 2, 10, 1),
    ...passes(130, 2, 20, 3),
    // Not possession: an injury clearance and a shoot-out kick (period 5) are left out of the share.
    { id: 140, player: null, match: 1, team: 20, type: 'Pass', outcome: 'Injury Clearance' },
    { id: 141, player: null, match: 2, team: 10, type: 'Pass', outcome: 'Complete', period: 5 },
    // Player 5: two tackles won in match 1, one interception in match 2. Player 6: one tackle won.
    { id: 150, player: 5, match: 1, team: 10, type: 'Duel', outcome: 'Won' },
    { id: 151, player: 5, match: 1, team: 10, type: 'Duel', outcome: 'Success In Play' },
    { id: 152, player: 5, match: 2, team: 10, type: 'Interception', outcome: 'Won' },
    { id: 153, player: 6, match: 2, team: 20, type: 'Duel', outcome: 'Won' },
  ]);
  await applyPlayerMetrics(duck.conn, cfg);
});
afterAll(() => duck.close());

const season = async (player: number, id: string) =>
  (
    await q<{ total: number | null; per90: number | null }>(
      duck,
      `SELECT total, per90 FROM player_season_metric WHERE player_id = ${player} AND metric_id = '${id}'`,
    )
  )[0];

describe('possession-adjusted tackles and interceptions', () => {
  it('weights each match by the minutes played in it, not the team season average', async () => {
    expect((await season(5, 'possession_share'))?.total).toBeCloseTo(62.5, 9);
    expect((await season(6, 'possession_share'))?.total).toBeCloseTo(50, 9);
  });

  it('scales the raw counts by the player factor and keeps the raw counts as they are', async () => {
    expect((await season(5, 'tackles_won'))?.total).toBe(2);
    expect((await season(5, 'tackles_won_padj'))?.total).toBeCloseTo(2 * F5, 9);
    expect((await season(5, 'tackles_won_padj'))?.per90).toBeCloseTo((2 * F5 * 90) / 120, 9);
    expect((await season(5, 'interceptions'))?.total).toBe(1);
    expect((await season(5, 'interceptions_padj'))?.total).toBeCloseTo(F5, 9);
    // At 50% the factor is exactly 1.
    expect((await season(6, 'tackles_won_padj'))?.total).toBeCloseTo(1, 9);
  });

  it('writes per-match adjusted counts that add up to the season total', async () => {
    const r = await q<{ match_id: number; total: number }>(
      duck,
      `SELECT match_id, total FROM player_match_metric
       WHERE player_id = 5 AND metric_id = 'tackles_won_padj' ORDER BY match_id`,
    );
    expect(r).toHaveLength(1);
    expect(r[0]?.match_id).toBe(1);
    expect(r[0]?.total).toBeCloseTo(2 * F5, 9);
  });
});
