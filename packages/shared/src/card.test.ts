import { describe, expect, it } from 'vitest';
import { CHART_TYPES, CardSchema, type Card } from './card';

/** Minimal valid card; each test breaks exactly one thing. */
function card(overrides: Partial<Card> = {}): Card {
  return {
    id: 'c1',
    title: 'Goals',
    type: 'kpi',
    subtitle: '',
    labels: [],
    series: [],
    kpis: [{ label: 'Goals', value: 3 }],
    rows: [],
    insight: '',
    insight_source: 'deterministic',
    insight_basis: '',
    suggested_questions: [],
    has_data: true,
    empty_reason: null,
    caveats: [],
    meta: {},
    period_scope: 'snapshot',
    period: null,
    ...overrides,
  };
}

describe('CardSchema', () => {
  it('accepts a card with data', () => {
    expect(CardSchema.safeParse(card()).success).toBe(true);
  });

  it('rejects no data without an empty_reason (nothing is silently empty)', () => {
    const res = CardSchema.safeParse(card({ has_data: false, kpis: [], empty_reason: null }));
    expect(res.success).toBe(false);
  });

  it('rejects a whitespace-only empty_reason', () => {
    expect(
      CardSchema.safeParse(card({ has_data: false, kpis: [], empty_reason: '   ' })).success,
    ).toBe(false);
  });

  it('accepts no data when the reason is stated', () => {
    const res = CardSchema.safeParse(
      card({ has_data: false, kpis: [], empty_reason: 'No shots in this window.' }),
    );
    expect(res.success).toBe(true);
  });

  it('rejects has_data true over empty series, kpis and rows', () => {
    expect(CardSchema.safeParse(card({ has_data: true, kpis: [] })).success).toBe(false);
  });

  it('rejects a filtered card that does not report its window', () => {
    expect(CardSchema.safeParse(card({ period_scope: 'filtered', period: null })).success).toBe(
      false,
    );
  });

  it('declares the football visual types next to the reference ones', () => {
    expect(CHART_TYPES).toEqual(
      expect.arrayContaining([
        'bar',
        'line',
        'donut',
        'kpi',
        'table',
        'shot_map',
        'percentile_bars',
        'waterfall',
      ]),
    );
  });

  it('rejects an unknown chart type', () => {
    expect(CardSchema.safeParse({ ...card(), type: 'pie3d' }).success).toBe(false);
  });

  it('keeps the reference to_dict keys exactly', () => {
    expect(Object.keys(CardSchema.parse(card())).sort()).toEqual(
      [
        'id',
        'title',
        'type',
        'subtitle',
        'labels',
        'series',
        'kpis',
        'rows',
        'insight',
        'insight_source',
        'insight_basis',
        'suggested_questions',
        'has_data',
        'empty_reason',
        'caveats',
        'meta',
        'period_scope',
        'period',
      ].sort(),
    );
  });
});
