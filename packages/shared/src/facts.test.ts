import { describe, expect, it } from 'vitest';
import { FactSchema, placeholderIds } from './facts';

describe('FactSchema', () => {
  const fact = {
    id: 'f12',
    kind: 'number',
    value: 0.42,
    display: '0.42',
    evidence: { cardRef: 'key_metrics_table', field: 'xg_per90' },
  };

  it('accepts a fact with card evidence', () => {
    expect(FactSchema.safeParse(fact).success).toBe(true);
  });

  it('accepts tool-handle evidence', () => {
    expect(
      FactSchema.safeParse({ ...fact, evidence: { toolHandle: 'q1', field: 'n' } }).success,
    ).toBe(true);
  });

  it('rejects evidence that names neither a card nor a handle', () => {
    expect(FactSchema.safeParse({ ...fact, evidence: { field: 'x' } }).success).toBe(false);
  });

  it('accepts band, trend, polarity and low-sample fields, and rejects an unknown band', () => {
    const extra = {
      band: 'good',
      trend: 'declining',
      polarity: 'lower_better',
      lowSample: true,
      metricId: 'fouls_committed',
    };
    expect(FactSchema.safeParse({ ...fact, ...extra }).success).toBe(true);
    expect(FactSchema.safeParse({ ...fact, band: 'great' }).success).toBe(false);
  });

  it('rejects an id that is not f<digits>', () => {
    expect(FactSchema.safeParse({ ...fact, id: '12' }).success).toBe(false);
  });
});

describe('placeholderIds', () => {
  it('lists placeholders in order, keeping malformed ones so they can be rejected', () => {
    expect(placeholderIds('{f1} outscored {f2}, not {12} or {f3}.')).toEqual([
      'f1',
      'f2',
      '12',
      'f3',
    ]);
  });

  it('returns nothing for plain text', () => {
    expect(placeholderIds('no placeholders here')).toEqual([]);
  });
});
