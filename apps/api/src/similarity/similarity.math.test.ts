import { describe, expect, it } from 'vitest';
import { dimensionWeights, explainPair, roundScore, weightedCosine } from './similarity.math';

const ONES = [1, 1, 1];

describe('weightedCosine (three players, hand-computed)', () => {
  const t = [2, 1, 0];
  const same = [4, 2, 0]; // same direction, double the volume
  const half = [2, 0, 1]; // dot 4, norms sqrt5 * sqrt5
  const opposite = [-2, -1, 0];

  it('is 1 for the same direction whatever the volume', () => {
    expect(weightedCosine(t, same, ONES)).toBeCloseTo(1, 12);
  });
  it('is dot / (|a||b|) otherwise', () => {
    expect(weightedCosine(t, half, ONES)).toBeCloseTo(4 / 5, 12);
  });
  it('is -1 for opposite profiles', () => {
    expect(weightedCosine(t, opposite, ONES)).toBeCloseTo(-1, 12);
  });
  it('weights move the angle: doubling dimension 0 makes the shared dimension count for more', () => {
    // a = (2,1,0), b = (2,0,1) with w = (2,1,1): a' = (4,1,0), b' = (4,0,1): dot 16, norms sqrt17 each
    expect(weightedCosine(t, half, [2, 1, 1])).toBeCloseTo(16 / 17, 12);
  });
  it('gives 0 for a vector with no direction rather than NaN', () => {
    expect(weightedCosine([0, 0, 0], t, ONES)).toBe(0);
  });
  it('rejects mismatched widths: comparing different metrics would be silent nonsense', () => {
    expect(() => weightedCosine([1, 2], [1, 2, 3], ONES)).toThrow(/widths differ/);
  });
});

describe('dimensionWeights', () => {
  it('weighs key metrics of the group by the tunable and the rest by 1', () => {
    // ST key metrics include np_goals and xa; fouls_won is not one
    expect(dimensionWeights('ST', ['np_goals', 'fouls_won', 'xa'])).toEqual([1.5, 1, 1.5]);
  });
});

describe('explainPair', () => {
  const dims = ['np_goals', 'xa', 'fouls_won', 'pressures'];

  it('names the top 3 dims by min(z) above 0.5, strongest first, and the biggest gap', () => {
    const a = [2.0, 1.2, 0.6, 3.0];
    const b = [1.5, 2.5, 0.4, -1.0];
    const e = explainPair(dims, a, b);
    // min(z): np_goals 1.5, xa 1.2, fouls_won 0.4 (below the bar), pressures -1.0
    expect(e.shared_strengths.map((s) => s.metric_id)).toEqual(['np_goals', 'xa']);
    expect(e.shared_strengths[0]).toMatchObject({
      label: 'Non-penalty goals',
      z_target: 2.0,
      z_other: 1.5,
    });
    // |a-b|: 0.5, 1.3, 0.2, 4.0
    expect(e.biggest_difference).toMatchObject({
      metric_id: 'pressures',
      higher: 'target',
      z_target: 3.0,
      z_other: -1.0,
    });
  });

  it('caps shared strengths at three', () => {
    const e = explainPair(
      ['np_goals', 'xa', 'fouls_won', 'pressures'],
      [2, 2, 2, 2],
      [1, 3, 2.5, 0.9],
    );
    expect(e.shared_strengths.map((s) => s.metric_id)).toEqual(['xa', 'fouls_won', 'np_goals']);
  });

  it('has no shared strengths when nothing clears the bar, and no difference for identical vectors', () => {
    const e = explainPair(dims, [0.5, 0.5, 0, 0], [0.5, 0.5, 0, 0]);
    expect(e.shared_strengths).toEqual([]); // strictly greater than 0.5
    expect(e.biggest_difference).toBeNull();
  });

  it('says which side is higher', () => {
    expect(explainPair(['xa'], [0], [2]).biggest_difference?.higher).toBe('other');
  });
});

describe('roundScore', () => {
  it('rounds to the tunable places', () => {
    expect(roundScore(0.123456)).toBe(0.123);
    expect(roundScore(1)).toBe(1);
  });
});
