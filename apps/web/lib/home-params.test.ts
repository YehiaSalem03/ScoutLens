import { describe, expect, it } from 'vitest';
import { DEFAULT_MIN_MINUTES, resolveSort, toSearchParams, homeParsers } from './home-params';

const base = {
  q: '',
  comp: null,
  pos: null,
  ageMin: null,
  ageMax: null,
  minMinutes: DEFAULT_MIN_MINUTES,
  sort: null,
  dir: 'desc',
  page: 1,
} as const;

describe('home defaults', () => {
  it('sorts by non-penalty xG when nothing is chosen, never by minutes', () => {
    expect(resolveSort({ sort: null, pos: null })).toBe('npxg');
  });

  it("sorts by the position's lead key metric when a position is chosen", () => {
    expect(resolveSort({ sort: null, pos: 'ST' })).toBe('np_goals');
    expect(resolveSort({ sort: null, pos: 'GK' })).toBe('progressive_passes');
  });

  it('keeps an explicit sort', () => {
    expect(resolveSort({ sort: 'name', pos: 'ST' })).toBe('name');
  });

  it('asks the API for 900+ minutes by default', () => {
    expect(homeParsers.minMinutes.defaultValue).toBe(900);
    expect(toSearchParams({ ...base }).minMinutes).toBe(900);
    expect(toSearchParams({ ...base }).sort).toBe('npxg');
  });
});
