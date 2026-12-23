import { describe, expect, it } from 'vitest';
import { hasWords, queryWords, teamNickname } from './match-words';

describe('queryWords', () => {
  it('splits into accent-folded words', () => {
    expect(queryWords('  Mesut   Özil ')).toEqual(['mesut', 'ozil']);
  });

  it('drops "v" and "vs" only between other words', () => {
    expect(queryWords('Chelsea v Leicester')).toEqual(['chelsea', 'leicester']);
    expect(queryWords('Chelsea vs. Leicester')).toEqual(['chelsea', 'leicester']);
    expect(queryWords('v')).toEqual(['v']);
    expect(queryWords('chelsea v')).toEqual(['chelsea', 'v']);
    expect(queryWords('van persie')).toEqual(['van', 'persie']);
  });
});

describe('hasWords', () => {
  it('wants every word, in any order and across fields', () => {
    expect(hasWords(queryWords('leicester chelsea'), 'Chelsea', 'Leicester City')).toBe(true);
    expect(hasWords(queryWords('man city'), 'Manchester City')).toBe(true);
    expect(hasWords(queryWords('man city'), 'Manchester United')).toBe(false);
  });
});

describe('teamNickname', () => {
  it('knows the two short names that are not part of the full one', () => {
    expect(teamNickname('Manchester United')).toBe('man utd');
    expect(teamNickname('Tottenham Hotspur')).toBe('spurs');
    expect(teamNickname('Chelsea')).toBeUndefined();
  });
});
