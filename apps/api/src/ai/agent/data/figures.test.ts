import { describe, expect, it } from 'vitest';
import { inSentence } from './figures';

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
