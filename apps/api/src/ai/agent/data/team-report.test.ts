import { describe, expect, it } from 'vitest';
import { largerPart } from './team-report.query';

describe('largerPart', () => {
  it('names the part that moved the results more, whichever way it went', () => {
    expect(largerPart(-10.65, 8.91)).toBe('their own finishing');
    expect(largerPart(1.21, 13.84)).toBe('goalkeeping and opponent finishing');
    expect(largerPart(5, 0)).toBe('their own finishing');
  });

  it('names neither when both are small', () => {
    expect(largerPart(-1.42, 0.68)).toMatch(/^neither/);
    expect(largerPart(-2.25, 4.99)).toMatch(/^neither/);
  });
});
