import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ShrinkagePriors } from '../../apply-models/shrinkage.ts';
import type { Duck } from '../../build/duck.ts';
import { applyPlayerMetrics } from './apply.ts';
import { defaultPlayerMetricConfig } from './config.ts';
import { addCompetition, addEvents, newDb, q } from './test-support.ts';
import type { Ev } from './test-support.ts';

/**
 * Three matches, five CB-ish players on one team. Players 1 to 3 play 270 minutes (above the
 * per-90 bar), player 4 plays 90 (under the bar, over the shrinkage bar), player 5 plays 20 (under both).
 * Pass completion is 5/10 for every one of players 1 to 4, so shrinkage must pull all of them towards
 * the prior at 80% and the short-minutes player furthest.
 */
const cfg = {
  ...defaultPlayerMetricConfig(),
  minMinutesLeague: 200,
  minPoolSize: 3,
  shrinkageMinMinutes: 45,
  minRateAttempts: { pass_completion_pct: 1 },
};

const priors: ShrinkagePriors = {
  model_id: 'shrink-eb-test',
  scope: 'test',
  level: 0.8,
  min_minutes: 45,
  metrics: {
    pass_completion_pct: { family: 'beta', groups: { CB: { a: 16, b: 4, deff: 1, n: 30 } } },
    xt_added: { family: 'normal', groups: { CB: { mu: 0.05, tau2: 0.0004, n: 30 } } },
  },
};

let eventId = 0;
function passes(player: number, match: number, complete: number, incomplete: number): Ev[] {
  const out: Ev[] = [];
  for (let i = 0; i < complete + incomplete; i += 1) {
    eventId += 1;
    out.push({
      id: eventId,
      player,
      match,
      type: 'Pass',
      outcome: i < complete ? 'Complete' : 'Incomplete',
      x: 40,
      y: 40,
      endX: 50,
      endY: 40,
      xt: i < complete ? 0.02 * (match + 1) : 0,
    });
  }
  return out;
}

let duck: Duck;
beforeAll(async () => {
  duck = await newDb();
  await addCompetition(duck, {
    matches: [
      { id: 1, date: '2020-01-01' },
      { id: 2, date: '2020-01-08' },
      { id: 3, date: '2020-01-15' },
    ],
    appearances: [1, 2, 3].flatMap((m) => [
      ...[1, 2, 3].map((p) => ({
        player: p,
        match: m,
        minutes: 90,
        spells: [['CB', 90]] as [string, number][],
      })),
      ...(m === 1
        ? [
            { player: 4, match: m, minutes: 90, spells: [['CB', 90]] as [string, number][] },
            { player: 5, match: m, minutes: 20, spells: [['CB', 20]] as [string, number][] },
          ]
        : []),
    ]),
  });
  const events: Ev[] = [];
  for (const p of [1, 2, 3, 4]) {
    for (const m of p === 4 ? [1] : [1, 2, 3]) events.push(...passes(p, m, p === 4 ? 5 : 5, 5));
  }
  events.push(...passes(5, 1, 1, 1));
  await addEvents(duck, events);
  await applyPlayerMetrics(duck.conn, cfg, priors);
});
afterAll(() => duck.close());

interface Row {
  player_id: number;
  shrunk: number;
  lo: number;
  hi: number;
  pct: number | null;
  pct_lo: number | null;
  pct_hi: number | null;
}
const rowsOf = (): Promise<Row[]> =>
  q<Row>(
    duck,
    `SELECT player_id, shrunk, lo, hi, pct, pct_lo, pct_hi FROM player_season_shrunk
     WHERE metric_id = 'pass_completion_pct' ORDER BY player_id`,
  );

describe('player_season_shrunk', () => {
  it('has a row for players over the shrinkage bar, including the one under the per-90 bar, and none below it', async () => {
    const r = await rowsOf();
    expect(r.map((x) => x.player_id)).toEqual([1, 2, 3, 4]);
    const [raw4] = await q<{ per90: number | null; percentile: number | null }>(
      duck,
      `SELECT per90, percentile FROM player_season_metric WHERE player_id = 4 AND metric_id = 'pass_completion_pct'`,
    );
    expect(raw4?.percentile).toBeNull();
  });

  it('shrinks a 50% completion towards the prior (80%), more for the short sample, with ordered intervals', async () => {
    const [p1, , , p4] = await rowsOf();
    expect(p1?.shrunk).toBeGreaterThan(50);
    expect(p1?.shrunk).toBeLessThan(80);
    expect(p4?.shrunk).toBeGreaterThan(p1?.shrunk ?? 0);
    for (const r of await rowsOf()) {
      expect(r.lo).toBeLessThan(r.shrunk);
      expect(r.shrunk).toBeLessThan(r.hi);
    }
    expect((p4?.hi ?? 0) - (p4?.lo ?? 0)).toBeGreaterThan((p1?.hi ?? 0) - (p1?.lo ?? 0));
  });

  it('reads the percentile against the eligible pool, lo <= est <= hi', async () => {
    const [, , , p4] = await rowsOf();
    expect(p4?.pct).not.toBeNull();
    expect(p4?.pct_lo as number).toBeLessThanOrEqual(p4?.pct as number);
    expect(p4?.pct as number).toBeLessThanOrEqual(p4?.pct_hi as number);
  });

  it("gives a signed metric a posterior from the player's own match-to-match spread", async () => {
    const r = await q<{ player_id: number; shrunk: number; post_sd: number; unit_var: number }>(
      duck,
      `SELECT player_id, shrunk, post_sd, unit_var FROM player_season_shrunk WHERE metric_id = 'xt_added' ORDER BY player_id`,
    );
    expect(r.map((x) => x.player_id)).toEqual([1, 2, 3, 4]);
    for (const x of r) {
      expect(x.post_sd).toBeGreaterThan(0);
      expect(x.unit_var).toBeGreaterThanOrEqual(0);
    }
  });

  it('writes nothing without priors', async () => {
    await applyPlayerMetrics(duck.conn, cfg);
    const [r] = await q<{ n: string }>(
      duck,
      'SELECT count(*)::VARCHAR AS n FROM player_season_shrunk',
    );
    expect(r?.n).toBe('0');
  });
});
