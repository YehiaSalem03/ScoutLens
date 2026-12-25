import { describe, expect, it } from 'vitest';
import { ageFigure, inSentence } from './figures';

describe('inSentence', () => {
  it.each([
    ['Pass completion', 'pass completion'],
    ['Non-penalty xG', 'non-penalty xG'],
    ['VAEP', 'VAEP'],
    ['xT added', 'xT added'],
  ])('writes %s as %s', (label, expected) => {
    expect(inSentence(label)).toBe(expected);
  });
});

describe('ageFigure', () => {
  it('gives whole years, not yet the next birthday', () => {
    expect(ageFigure(23.94, 'Alan Testman')?.value).toBe(23);
    expect(ageFigure(null, 'Alan Testman')).toBeNull();
  });
});
