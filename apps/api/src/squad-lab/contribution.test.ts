import { describe, expect, it } from 'vitest';
import {
  contributionPer90,
  estimate,
  roundTo,
  splitHalfStdError,
  type MatchRates,
} from './contribution';

const base = {
  matches: 38,
  teamXgForPerMatch: 1.64,
  outgoingStdError: null,
  incomingStdError: null,
  adjustment: 1,
};

describe('contributionPer90', () => {
  it('adds the finishing component the toggle picks to xA', () => {
    const rates = { np_goals: 0.2, npxg: 0.3, xa: 0.1 };
    expect(contributionPer90(rates, false)?.per90).toBeCloseTo(0.3, 12);
    expect(contributionPer90(rates, true)?.per90).toBeCloseTo(0.4, 12);
  });

  it('counts one missing component as 0 and says so, but refuses when both are missing', () => {
    const c = contributionPer90({ np_goals: null, npxg: null, xa: 0.2 }, false);
    expect(c?.per90).toBeCloseTo(0.2, 12);
    expect(c?.notes).toEqual([
      'No non-penalty goals per 90 is published for this player; counted as 0.',
    ]);
    expect(contributionPer90({ np_goals: null, npxg: null, xa: null }, true)).toBeNull();
  });
});

describe('roundTo', () => {
  it('rounds to the step without binary noise or negative zero', () => {
    expect(roundTo(0.18, 0.1)).toBe(0.2);
    expect(roundTo(6.84, 0.5)).toBe(7);
    expect(roundTo(-0.01, 0.1)).toBe(0);
    expect(Object.is(roundTo(-0.01, 0.1), 0)).toBe(true);
    expect(roundTo(0.3 * 3, 0.1)).toBe(0.9);
  });
});

describe('estimate (hand-computed)', () => {
  // Outgoing 0.30 npxG + 0.10 xA = 0.40; incoming 0.50 + 0.20 = 0.70 per 90.
  const regress = {
    ...base,
    outgoing: { per90: 0.4, notes: [] },
    incoming: { per90: 0.7, notes: [] },
    minutesShare: 0.6,
  };

  it('scales the difference by minutes share: 0.3 x 0.6 = 0.18 per match, x 38 = 6.84 goals', () => {
    const e = estimate(regress);
    expect(e.deltaPerMatch).toBe(0.2);
    expect(e.deltaSeasonGoals).toBe(7);
    expect(e.currentPerMatch).toBe(1.6);
    expect(e.projectedPerMatch).toBe(1.8);
    expect(e.range).toBeNull();
  });

  it('halving the adjustment halves the change: 0.09 per match, 3.42 goals', () => {
    const e = estimate({ ...regress, adjustment: 0.5 });
    expect(e.deltaPerMatch).toBe(0.1);
    expect(e.deltaSeasonGoals).toBe(3.5);
  });

  it('a finishing-persists case: (0.9 + 0.2) - (0.2 + 0.1) = 0.8, x 0.6 = 0.48, x 38 = 18.24', () => {
    const e = estimate({
      ...regress,
      outgoing: { per90: 0.3, notes: [] },
      incoming: { per90: 1.1, notes: [] },
    });
    expect(e.deltaPerMatch).toBe(0.5);
    expect(e.deltaSeasonGoals).toBe(18);
  });

  it('a downgrade is negative and a no-change is plain 0', () => {
    expect(
      estimate({ ...regress, incoming: { per90: 0.1, notes: [] } }).deltaSeasonGoals,
    ).toBeLessThan(0);
    const flat = estimate({ ...regress, incoming: { per90: 0.4, notes: [] } });
    expect(Object.is(flat.deltaPerMatch, 0)).toBe(true);
  });

  it('builds the range in quadrature: sqrt(0.1^2 + 0.2^2) x 0.6 = 0.1342 either side', () => {
    const e = estimate({ ...regress, outgoingStdError: 0.1, incomingStdError: 0.2 });
    expect(e.range).toEqual({ perMatchLow: 0, perMatchHigh: 0.3, seasonLow: 1.5, seasonHigh: 12 });
  });

  it('leaves xG-for blank when the model was not applied', () => {
    const e = estimate({ ...regress, teamXgForPerMatch: null });
    expect(e.currentPerMatch).toBeNull();
    expect(e.projectedPerMatch).toBeNull();
    expect(e.deltaPerMatch).toBe(0.2);
  });
});

describe('splitHalfStdError', () => {
  const match = (npxg: number, xa: number, minutes = 90): MatchRates => ({
    minutes,
    np_goals: 0,
    npxg,
    xa,
  });
  const season = (n: number, firstHalf: MatchRates, secondHalf: MatchRates): MatchRates[] =>
    Array.from({ length: n }, (_, i) => (i < Math.ceil(n / 2) ? firstHalf : secondHalf));

  it('is half the gap between the halves: (0.5 - 0.2) / 2 = 0.15 per 90', () => {
    expect(splitHalfStdError(season(10, match(0.4, 0.1), match(0.2, 0)), true)).toBeCloseTo(
      0.15,
      12,
    );
  });

  it('uses goals instead of npxG when finishing persists', () => {
    const goals = (g: number): MatchRates => ({ minutes: 90, np_goals: g, npxg: 0, xa: 0 });
    expect(splitHalfStdError(season(10, goals(1), goals(0)), false)).toBeCloseTo(0.5, 12);
  });

  it('refuses when a half is short of minutes, or there is one match', () => {
    expect(splitHalfStdError(season(6, match(0.4, 0.1), match(0.2, 0)), true)).toBeNull();
    expect(splitHalfStdError([match(0.4, 0.1)], true)).toBeNull();
  });

  it('ignores matches with no minutes', () => {
    const withBench = [...season(10, match(0.4, 0.1), match(0.2, 0)), match(9, 9, 0)];
    expect(splitHalfStdError(withBench, true)).toBeCloseTo(0.15, 12);
  });
});
