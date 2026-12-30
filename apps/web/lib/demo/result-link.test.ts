import { describe, expect, it } from 'vitest';
import { readResult, resultQuery } from './result-link';

const read = (query: string) => readResult(new URLSearchParams(query));

describe('a result in a link', () => {
  it('goes there and back', () => {
    expect(read('route=scout&pick=B&guess=12')).toEqual({ route: 'scout', pick: 'B', guess: 12 });
    expect(read('route=scout&pick=A')).toEqual({ route: 'scout', pick: 'A' });
    expect(resultQuery({ route: 'scout', pick: 'C', guess: 99 })).toBe(
      'route=scout&pick=C&guess=99',
    );
  });

  it('carries the analyst’s plan and the man marked', () => {
    const query = 'route=analyst&pick=C&mark=B&guess=60';
    expect(read(query)).toEqual({ route: 'analyst', pick: 'C', mark: 'B', guess: 60 });
    expect(resultQuery(read(query)!)).toBe(query);
  });

  it('carries the fan’s answers and club', () => {
    const query = 'route=fan&pick=A&quick=C&guess=30&race=23&titles=0&club=22';
    expect(read(query)).toEqual({
      route: 'fan',
      pick: 'A',
      quick: 'C',
      guess: 30,
      race: 23,
      titles: 0,
      club: 22,
    });
    expect(resultQuery(read(query)!)).toBe(query);
  });

  it.each([
    '',
    'route=fan&pick=A&race=0',
    'route=fan&pick=A&race=39',
    'route=fan&pick=A&titles=1001',
    'route=fan&pick=A&titles=01',
    'route=fan&pick=A&club=abc',
    'route=scout&pick=A&race=23',
    'route=analyst&pick=A&club=22',
    'route=analyst&pick=A&mark=D',
    'route=scout&pick=A&mark=A',
    'route=scout',
    'pick=A',
    'route=fan&pick=C',
    'route=scout&pick=A&quick=A',
    'route=scout&pick=D',
    'route=scout&pick=a',
    'route=scout&pick=A&guess=0',
    'route=scout&pick=A&guess=100',
    'route=scout&pick=A&guess=1.5',
    'route=scout&pick=A&guess=',
    'route=scout&pick=A&pick=B',
  ])('refuses %s', (query) => {
    expect(read(query)).toBeNull();
  });

  it('refuses a key given twice to a page', () => {
    expect(readResult({ route: 'scout', pick: ['A', 'B'] })).toBeNull();
    expect(readResult({ route: 'scout', pick: 'A', utm: undefined })).toEqual({
      route: 'scout',
      pick: 'A',
    });
  });
});
