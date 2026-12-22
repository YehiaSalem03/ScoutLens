/**
 * The committed priors against the metric catalog. The priors are fitted in Python from their own
 * config, so nothing else notices when that config names a metric wrongly: a helper count fitted as
 * a metric, or a rate fitted with the family for counts, builds without an error.
 */
import { describe, expect, it } from 'vitest';
import {
  METRICS_CATALOG,
  SUPPORT_COUNT_IDS,
  metricById,
} from '../../../../packages/shared/src/metrics-catalog.ts';
import { loadShrinkagePriors } from './shrinkage.ts';

describe('committed shrinkage priors', () => {
  it('cover published metrics only', async () => {
    const ids = Object.keys((await loadShrinkagePriors()).metrics);
    const published = new Set(METRICS_CATALOG.map((m) => m.id));
    const helpers = new Set<string>(SUPPORT_COUNT_IDS);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !published.has(id))).toEqual([]);
    expect(ids.filter((id) => helpers.has(id))).toEqual([]);
  });

  it('use the beta family for rates and for nothing else', async () => {
    const { metrics } = await loadShrinkagePriors();
    const wrong = Object.entries(metrics)
      .filter(([id, prior]) => (prior.family === 'beta') !== (metricById(id)?.kind === 'rate'))
      .map(([id, prior]) => `${id}: ${prior.family}`);
    expect(wrong).toEqual([]);
  });
});
