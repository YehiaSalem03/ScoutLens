import { describe, expect, it } from 'vitest';
import { CHART_COLORS, percentileColor, seriesColor } from './chart-theme';

describe('chart-theme', () => {
  it('never cycles past six categorical colours without wrapping deterministically', () => {
    expect(CHART_COLORS).toHaveLength(6);
    expect(seriesColor(6)).toBe(seriesColor(0));
  });

  it('maps percentile bands to status colours and null to the neutral line', () => {
    expect(percentileColor(90)).toBe('var(--positive)');
    expect(percentileColor(50)).toBe('var(--chart-1)');
    expect(percentileColor(25)).toBe('var(--warning)');
    expect(percentileColor(5)).toBe('var(--negative)');
    expect(percentileColor(null)).toBe('var(--line)');
  });
});
