import { describe, expect, it } from 'vitest';
import {
  METRICS_CATALOG,
  POSITION_GROUPS,
  SUPPORT_COUNT_IDS,
  keyMetricIds,
  metricById,
  panelMetricIds,
  vectorMetricIds,
} from './metrics-catalog';
import { TUNABLES } from './tunables';

describe('metrics catalog', () => {
  it('has unique ids and a provenance on every polarity', () => {
    const ids = METRICS_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of METRICS_CATALOG) expect(m.polarityProvenance.trim()).not.toBe('');
  });

  it('key metrics are ranked for their group and never neutral-only', () => {
    for (const g of POSITION_GROUPS) {
      const keys = keyMetricIds(g);
      expect(keys.length).toBeGreaterThanOrEqual(2);
      for (const id of keys) {
        const m = metricById(id);
        expect(m?.groups).toContain(g);
        expect(m?.polarity).not.toBe('neutral');
      }
    }
  });

  it('rate metrics name their count metrics and have a minimum-attempts tunable', () => {
    for (const m of METRICS_CATALOG.filter((x) => x.kind === 'rate')) {
      expect(m.rate).toBeDefined();
      const known = new Set<string>([...METRICS_CATALOG.map((x) => x.id), ...SUPPORT_COUNT_IDS]);
      expect(known.has(m.rate?.numerator ?? '')).toBe(true);
      expect(known.has(m.rate?.denominator ?? '')).toBe(true);
      expect(TUNABLES.metrics.minRateAttempts.value[m.id]).toBeGreaterThan(0);
    }
  });

  it('keeps panel metrics out of the vector and the key metrics', () => {
    const panel = METRICS_CATALOG.filter((m) => m.panel !== null);
    expect(panel.map((m) => m.id)).toEqual(
      expect.arrayContaining(['aerials_won', 'aerials_lost', 'aerial_win_pct']),
    );
    for (const m of panel) {
      expect(m.inVector, m.id).toBe(false);
      expect(m.keyFor, m.id).toEqual([]);
      for (const g of POSITION_GROUPS)
        expect(vectorMetricIds(g, { xg: true, xt: true })).not.toContain(m.id);
    }
    expect(panelMetricIds('aerials')).toEqual(['aerials_won', 'aerials_lost', 'aerial_win_pct']);
  });

  it('appends panel metrics after the core set, so no core position moves', () => {
    const firstPanel = METRICS_CATALOG.findIndex((m) => m.panel !== null);
    expect(METRICS_CATALOG.slice(firstPanel).every((m) => m.panel !== null)).toBe(true);
  });

  it('drops model-dependent dimensions from the vector when the model is absent', () => {
    expect(vectorMetricIds('ST', { xg: true, xt: true })).toContain('npxg');
    expect(vectorMetricIds('ST', { xg: false, xt: true })).not.toContain('npxg');
    expect(vectorMetricIds('ST', { xg: true, xt: false })).not.toContain('xt_added');
    expect(vectorMetricIds('ST', { xg: true, xt: true })).not.toContain('pass_completion_pct');
  });
});
