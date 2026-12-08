import { describe, expect, it } from 'vitest';
import { CHART_COLORS, PERCENTILE_RAMP, percentileColor, seriesColor } from './chart-theme';

describe('chart-theme', () => {
  it('never cycles past six categorical colours without wrapping deterministically', () => {
    expect(CHART_COLORS).toHaveLength(6);
    expect(seriesColor(6)).toBe(seriesColor(0));
  });

  it('maps percentiles onto a five-step sequential ramp and null to the neutral line', () => {
    expect(percentileColor(100)).toBe(PERCENTILE_RAMP[4]);
    expect(percentileColor(90)).toBe('var(--pct-5)');
    expect(percentileColor(50)).toBe('var(--pct-3)');
    expect(percentileColor(25)).toBe('var(--pct-2)');
    expect(percentileColor(5)).toBe('var(--pct-1)');
    expect(percentileColor(null)).toBe('var(--line-strong)');
  });
});
