import { describe, expect, it } from 'vitest';
import { bandOf, trendOf } from './bands';

describe('bandOf', () => {
  it('cuts at 90, 70, 30 and 10', () => {
    expect(bandOf(100)).toBe('excellent');
    expect(bandOf(90)).toBe('excellent');
    expect(bandOf(89.9)).toBe('good');
    expect(bandOf(70)).toBe('good');
    expect(bandOf(69)).toBe('average');
    expect(bandOf(30)).toBe('average');
    expect(bandOf(29)).toBe('below_average');
    expect(bandOf(10)).toBe('below_average');
    expect(bandOf(9.9)).toBe('poor');
    expect(bandOf(0)).toBe('poor');
  });

  it('gives no band without a percentile', () => {
    expect(bandOf(null)).toBeNull();
    expect(bandOf(undefined)).toBeNull();
    expect(bandOf(Number.NaN)).toBeNull();
  });
});

describe('trendOf', () => {
  it('reads sign times polarity: a rise in fouls is declining', () => {
    expect(trendOf(2, 'lower_better')).toBe('declining');
    expect(trendOf(-2, 'lower_better')).toBe('improving');
    expect(trendOf(0.3, 'higher_better')).toBe('improving');
    expect(trendOf(-0.3, 'higher_better')).toBe('declining');
  });

  it('asserts no direction for neutral polarity or a missing change', () => {
    expect(trendOf(1, 'neutral')).toBeNull();
    expect(trendOf(1, undefined)).toBeNull();
    expect(trendOf(null, 'higher_better')).toBeNull();
  });

  it('calls a change under the stable share of the earlier value stable', () => {
    expect(trendOf(0.01, 'higher_better', 1)).toBe('stable');
    expect(trendOf(0.2, 'higher_better', 1)).toBe('improving');
    expect(trendOf(0, 'higher_better')).toBe('stable');
  });
});
