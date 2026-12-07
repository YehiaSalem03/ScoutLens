import { describe, expect, it } from 'vitest';
import { flagCategorical, flagSeries } from './anomalies';

const labels = (n: number) => Array.from({ length: n }, (_, i) => `m${i + 1}`);

describe('flagSeries', () => {
  it('flags the one large step in an otherwise quiet series', () => {
    const values = [10, 10, 11, 10, 25, 24, 25];
    const flags = flagSeries(labels(7), values);
    expect(flags.map((f) => f.label)).toEqual(['m5']);
    expect(flags[0]).toMatchObject({ value: 25, previous: 10, delta: 15, delta_pct: 150 });
  });

  it('flags nothing in a flat series (the scale floor holds)', () => {
    expect(flagSeries(labels(5), [20, 21, 20, 21, 20])).toEqual([]);
  });

  it('orders flags by the size of the step, biggest first', () => {
    const values = [10, 11, 10, 11, 10, 40, 20];
    const flags = flagSeries(labels(7), values);
    expect(flags.map((f) => f.label)).toEqual(['m6', 'm7']);
  });

  it('honours minAbs so a per-90 series with small values can still flag', () => {
    const values = [0.3, 0.31, 0.3, 0.9, 0.88];
    expect(flagSeries(labels(5), values)).toEqual([]);
    const flags = flagSeries(labels(5), values, { minAbs: 0.15 });
    expect(flags.map((f) => f.label)).toEqual(['m4']);
    expect(flags[0]?.delta).toBeCloseTo(0.6, 4);
  });

  it('never treats a missing value as zero: steps touching a null are skipped', () => {
    // A zero reading would make m3 a 40 -> 0 collapse and m4 a 0 -> 40 surge.
    const flags = flagSeries(labels(5), [40, 40, null, 40, 40], { minAbs: 5 });
    expect(flags).toEqual([]);
  });

  it('returns [] for fewer than two points and reports a null delta_pct from a zero base', () => {
    expect(flagSeries(['a'], [1])).toEqual([]);
    expect(flagSeries(labels(3), [null, null, 4])).toEqual([]);
    const flags = flagSeries(labels(3), [0, 0, 5], { minAbs: 1 });
    expect(flags[0]?.delta_pct).toBeNull();
  });

  it('carries the series name onto every flag', () => {
    const flags = flagSeries(labels(3), [0, 0, 9], { minAbs: 1, seriesName: 'xG+xA per 90' });
    expect(flags[0]?.series_name).toBe('xG+xA per 90');
  });
});

describe('flagCategorical', () => {
  it('flags a category that holds most of the total, with its share', () => {
    const flags = flagCategorical(['CB', 'FB', 'ST'], [70, 20, 10]);
    expect(flags[0]).toMatchObject({ label: 'CB', previous: 20, delta: 50, delta_pct: 70 });
  });

  it('flags a dominant category by ratio even below the share cut-off', () => {
    const flags = flagCategorical(['a', 'b', 'c', 'd', 'e'], [30, 14, 14, 14, 14]);
    expect(flags.map((f) => f.label)).toContain('a');
  });

  it('flags an outlier against the median, and nothing when the values are even', () => {
    expect(flagCategorical(['a', 'b', 'c', 'd'], [25, 25, 25, 25])).toEqual([]);
    const flags = flagCategorical(['a', 'b', 'c', 'd', 'e', 'f'], [100, 12, 11, 10, 10, 9]);
    expect(flags[0]?.label).toBe('a');
  });

  it('returns [] for a single category or an all-zero total', () => {
    expect(flagCategorical(['a'], [5])).toEqual([]);
    expect(flagCategorical(['a', 'b'], [0, 0])).toEqual([]);
  });

  it('lists each label once', () => {
    const flags = flagCategorical(['a', 'b', 'c'], [90, 5, 5]);
    expect(new Set(flags.map((f) => f.label)).size).toBe(flags.length);
  });
});
