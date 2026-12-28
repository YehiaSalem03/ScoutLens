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

  it.each([
    '',
    'route=scout',
    'pick=A',
    'route=fan&pick=A',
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
