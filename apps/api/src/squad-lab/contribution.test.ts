import { describe, expect, it } from 'vitest';
import { contributionPer90, estimate, roundTo, spreadOf, type RateSpread } from './contribution';

const base = {
  matches: 38,
  teamXgForPerMatch: 1.64,
  outgoingSpread: null,
  incomingSpread: null,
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

  it('builds the 80% predictive range from the rates and the noise of the minutes played', () => {
    const out: RateSpread = { mean: 0.4, rateVar: 0.01, unitVar: 0.4 };
    const inc: RateSpread = { mean: 0.7, rateVar: 0.02, unitVar: 0.7 };
    // 22.8 ninety-minute stretches: var = 0.03 + 1.1 / 22.8 = 0.07825, sd 0.2797; 0.6 x 0.2797 x 1.2816 = 0.2151.
    // Centre 0.18 per match, so 0.18 -/+ 0.2151 = -0.035 to 0.395 per match.
    const e = estimate({ ...regress, outgoingSpread: out, incomingSpread: inc });
    expect(e.range).toEqual({ perMatchLow: 0, perMatchHigh: 0.4, seasonLow: -1.5, seasonHigh: 15 });
  });

  it('gives a wider range for fewer minutes and a longer one for more', () => {
    const out: RateSpread = { mean: 0.4, rateVar: 0.01, unitVar: 0.4 };
    const inc: RateSpread = { mean: 0.7, rateVar: 0.02, unitVar: 0.7 };
    const wide = (share: number) => {
      const r = estimate({
        ...regress,
        minutesShare: share,
        outgoingSpread: out,
        incomingSpread: inc,
      }).range;
      return r === null ? 0 : r.seasonHigh - r.seasonLow;
    };
    expect(wide(1)).toBeGreaterThan(wide(0.6));
  });

  it('widens the range to hold the headline when the shrunk centre sits away from it', () => {
    // Shrunk difference is 0, but the raw headline is +0.18 per match; the range must still contain it.
    const same: RateSpread = { mean: 0.5, rateVar: 0, unitVar: 0 };
    const e = estimate({ ...regress, outgoingSpread: same, incomingSpread: same });
    expect(e.range?.perMatchHigh).toBe(0.2);
    expect(e.range?.perMatchLow).toBe(0);
  });

  it('leaves xG-for blank when the model was not applied', () => {
    const e = estimate({ ...regress, teamXgForPerMatch: null });
    expect(e.currentPerMatch).toBeNull();
    expect(e.projectedPerMatch).toBeNull();
    expect(e.deltaPerMatch).toBe(0.2);
  });
});

describe('spreadOf', () => {
  const goals = { shrunk: 0.3, post_sd: 0.1, unit_var: 0.3 };
  const xa = { shrunk: 0.1, post_sd: 0.05, unit_var: 0.1 };

  it('adds the components: means, variances and unit variances', () => {
    const s = spreadOf(goals, xa);
    expect(s?.mean).toBeCloseTo(0.4, 12);
    expect(s?.rateVar).toBeCloseTo(0.01 + 0.0025, 12);
    expect(s?.unitVar).toBeCloseTo(0.4, 12);
  });

  it('is null with no component, or when one has no sampling variance', () => {
    expect(spreadOf(null, null)).toBeNull();
    expect(spreadOf(goals, { ...xa, unit_var: null })).toBeNull();
  });
});
