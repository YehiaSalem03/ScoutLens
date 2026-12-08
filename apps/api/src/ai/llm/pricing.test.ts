import { describe, expect, it, vi } from 'vitest';
import { estimateCost, resolvePrice, type PriceTable } from './pricing';

const TABLE: PriceTable = {
  'paid-mini': { input: 0.2, output: 1.2, cachedInput: 0.02 },
  'paid-mini-long': { input: 1, output: 2 },
  free: { input: 0, output: 0, freeTier: true },
};

describe('pricing', () => {
  it('resolves by longest prefix, so a dated snapshot prices as its base model', () => {
    expect(resolvePrice('paid-mini-2026-01-15', TABLE)).toEqual(TABLE['paid-mini']);
    expect(resolvePrice('paid-mini-long-x', TABLE)).toEqual(TABLE['paid-mini-long']);
  });

  it('hand-computed cost: 1,000 uncached + 1,000 cached in, 500 out', () => {
    // in: 1000*0.2/1e6 = 0.0002; cached: 1000*0.02/1e6 = 0.00002; out: 500*1.2/1e6 = 0.0006
    const c = estimateCost(
      'paid-mini',
      { inputTokens: 2000, outputTokens: 500, cachedInputTokens: 1000 },
      TABLE,
    );
    expect(c.costInputUsd).toBe(0.00022);
    expect(c.costOutputUsd).toBe(0.0006);
    expect(c.costUsd).toBe(0.00082);
    expect(c.priced).toBe(true);
    expect(c.freeTier).toBe(false);
  });

  it('prices free-tier models at 0 but priced and flagged free_tier', () => {
    const c = estimateCost('free', { inputTokens: 5000, outputTokens: 5000 }, TABLE);
    expect(c).toMatchObject({ priced: true, freeTier: true, costUsd: 0 });
  });

  it('unknown model: cost 0, priced false, and the caller is told so it can warn', () => {
    const warn = vi.fn();
    const c = estimateCost('mystery-1', { inputTokens: 10, outputTokens: 10 }, TABLE, warn);
    expect(c).toMatchObject({ priced: false, costUsd: 0 });
    expect(warn).toHaveBeenCalledWith('mystery-1');
  });

  it('never counts more cached tokens than input tokens', () => {
    const c = estimateCost(
      'paid-mini',
      { inputTokens: 100, outputTokens: 0, cachedInputTokens: 900 },
      TABLE,
    );
    expect(c.costInputUsd).toBe(0.000002);
  });
});
