import { describe, expect, it } from 'vitest';
import { CHART_COLORS, seriesColor } from './chart-theme';

describe('chart-theme', () => {
  it('never cycles past six categorical colours without wrapping deterministically', () => {
    expect(CHART_COLORS).toHaveLength(6);
    expect(seriesColor(6)).toBe(seriesColor(0));
  });
});
