import { describe, expect, it } from 'vitest';
import { MatchWindow } from '@scoutlens/shared';
import { CardBuilder } from './card';

const base = { id: 'c1', title: 'Goals', type: 'kpi' as const };

describe('CardBuilder', () => {
  it('computes has_data from series, kpis and rows', () => {
    const card = new CardBuilder({ ...base, kpis: [{ label: 'Goals', value: 3 }] }).toCard();
    expect(card.has_data).toBe(true);
  });

  it('throws when a card has no data and no empty_reason', () => {
    expect(() => new CardBuilder(base).toCard()).toThrow();
  });

  it('accepts no data with a stated reason', () => {
    const card = new CardBuilder({ ...base, emptyReason: 'No shots in this window.' }).toCard();
    expect(card).toMatchObject({ has_data: false, empty_reason: 'No shots in this window.' });
  });

  it('note() appends a caveat and ignores empty input', () => {
    const card = new CardBuilder({ ...base, kpis: [{ v: 1 }] })
      .note('3 matches missing from the source')
      .note(null)
      .note('')
      .toCard();
    expect(card.caveats).toEqual(['3 matches missing from the source']);
    expect(card.insight).toBe('');
  });

  it('defaults to snapshot so an untaught card never claims a filter applied', () => {
    const card = new CardBuilder({ ...base, kpis: [{ v: 1 }] }).toCard();
    expect(card).toMatchObject({ period_scope: 'snapshot', period: null });
  });

  it('applied() marks the card filtered and reports the window', () => {
    const card = new CardBuilder({ ...base, kpis: [{ v: 1 }] })
      .applied(MatchWindow.resolve('last_5', 12))
      .toCard();
    expect(card.period_scope).toBe('filtered');
    expect(card.period).toMatchObject({ preset: 'last_5', matches: 5 });
  });

  it('always states the insight as deterministic', () => {
    const card = new CardBuilder({ ...base, kpis: [{ v: 1 }], insight: 'Steady.' }).toCard();
    expect(card).toMatchObject({ insight_source: 'deterministic', insight_basis: '' });
  });
});
