import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MIN_MINUTES,
  PAGE_SIZE_COMPACT,
  PAGE_SIZE_DETAILED,
  parsePairs,
  resolveSort,
  serialisePairs,
  toSearchParams,
  homeParsers,
} from './home-params';

const base = {
  q: '',
  comp: null,
  pos: null,
  ageMin: null,
  ageMax: null,
  minMinutes: DEFAULT_MIN_MINUTES,
  role: null,
  midfield: null,
  weights: null,
  min: null,
  profile: null,
  sort: null,
  basis: 'total',
  dir: 'desc',
  page: 1,
  view: 'compact',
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

  it('ranks by the season total unless the per-90 rate is chosen', () => {
    expect(homeParsers.basis.defaultValue).toBe('total');
    expect(toSearchParams({ ...base }).basis).toBeUndefined();
    expect(toSearchParams({ ...base, basis: 'per90' }).basis).toBe('per90');
  });

  it('shows the compact table by default, 50 rows a page', () => {
    expect(homeParsers.view.defaultValue).toBe('compact');
    expect(toSearchParams({ ...base }).pageSize).toBe(PAGE_SIZE_COMPACT);
    expect(PAGE_SIZE_COMPACT).toBe(50);
  });

  it('keeps 20 rows a page in the detailed table', () => {
    expect(toSearchParams({ ...base, view: 'detailed' }).pageSize).toBe(PAGE_SIZE_DETAILED);
    expect(PAGE_SIZE_DETAILED).toBe(20);
  });

  it('does not send the view to the API', () => {
    expect(toSearchParams({ ...base, view: 'detailed' })).not.toHaveProperty('view');
  });
});

describe('scored search in the URL', () => {
  const weights = 'progressive_passes:3,pass_completion_pct:2';

  it('sorts by score once weights and a position are set, and sends the criteria', () => {
    expect(resolveSort({ sort: null, pos: 'CB', weights })).toBe('score');
    const q = toSearchParams({ ...base, pos: 'CB', weights, min: 'interceptions:60' });
    expect(q).toMatchObject({ sort: 'score', weights, min: 'interceptions:60' });
  });

  it('keeps an explicit sort, and ignores a stale sort=score with no weights', () => {
    expect(resolveSort({ sort: 'name', pos: 'CB', weights })).toBe('name');
    expect(resolveSort({ sort: 'score', pos: 'CB', weights: null })).toBe('progressive_passes');
    expect(resolveSort({ sort: 'score', pos: null, weights })).toBe('npxg');
  });

  it('does not send criteria without a position, which the API would reject', () => {
    const q = toSearchParams({ ...base, weights, min: 'interceptions:60' });
    expect(q.weights).toBeUndefined();
    expect(q.min).toBeUndefined();
    expect(q.sort).toBe('npxg');
  });

  it('round-trips the pairs and drops malformed entries', () => {
    expect(parsePairs(weights)).toEqual([
      { metric_id: 'progressive_passes', n: 3 },
      { metric_id: 'pass_completion_pct', n: 2 },
    ]);
    expect(serialisePairs(parsePairs(weights))).toBe(weights);
    expect(parsePairs('bad,x:y,ok_1:5')).toEqual([{ metric_id: 'ok_1', n: 5 }]);
    expect(parsePairs(null)).toEqual([]);
    expect(serialisePairs([])).toBeNull();
  });
});

describe('the 6 or 8 filter', () => {
  it('is sent only while midfielders are the chosen position', () => {
    expect(toSearchParams({ ...base, pos: 'DM_CM', midfield: 'six' }).midfield).toBe('six');
    expect(toSearchParams({ ...base, pos: 'ST', midfield: 'six' }).midfield).toBeUndefined();
    expect(toSearchParams({ ...base, midfield: 'eight' }).midfield).toBeUndefined();
  });
});
