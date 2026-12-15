import { describe, expect, it } from 'vitest';
import { termForLabel } from './term-for';

describe('termForLabel', () => {
  it.each([
    ['xG', 'xg'],
    ['Field tilt', 'field_tilt'],
    ['Rating', 'rating'],
    ['Expected assists (xA)', 'xa'],
    ['Key passes', 'key_pass'],
    ['xG against', 'xg'],
    ['xT added', 'xt_added'],
  ])('finds the entry for %s', (label, key) => {
    expect(termForLabel(label)).toBe(key);
  });

  it('leaves plain-English labels without an icon', () => {
    for (const label of ['Assists', 'Tackles won', 'Interceptions', 'Player', 'Shots']) {
      expect(termForLabel(label)).toBeUndefined();
    }
  });
});
