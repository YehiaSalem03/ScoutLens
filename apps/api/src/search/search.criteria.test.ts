import { describe, expect, it } from 'vitest';
import { parseCriteria } from './search.criteria';

const messages = (r: ReturnType<typeof parseCriteria>) => r.problems.map((p) => p.message);

describe('parseCriteria', () => {
  it('parses weights and floors in order', () => {
    const r = parseCriteria({
      pos: 'CB',
      weights: 'progressive_passes:3,pass_completion_pct:2',
      min: 'interceptions:60',
    });
    expect(r.problems).toEqual([]);
    expect(r.criteria.weights).toEqual([
      { metric_id: 'progressive_passes', weight: 3 },
      { metric_id: 'pass_completion_pct', weight: 2 },
    ]);
    expect(r.criteria.mins).toEqual([{ metric_id: 'interceptions', min: 60 }]);
  });

  it('is empty and valid when nothing is given', () => {
    expect(parseCriteria({})).toEqual({ criteria: { weights: [], mins: [] }, problems: [] });
  });

  it('requires pos whenever weights or min is given', () => {
    expect(parseCriteria({ weights: 'np_goals:1' }).problems.map((p) => p.path)).toContain('pos');
    expect(parseCriteria({ min: 'np_goals:50' }).problems.map((p) => p.path)).toContain('pos');
  });

  it('lists every problem, not only the first', () => {
    const r = parseCriteria({ pos: 'CB', weights: 'nope:1,np_goals:2,clearances:1,tackles_won:9' });
    expect(messages(r)).toEqual([
      'Unknown metric "nope".',
      '"np_goals" is not ranked for position CB.',
      '"clearances" is neutral (no better or worse direction), so it cannot be scored.',
      '"tackles_won" has 9; allowed values are 1 to 3.',
    ]);
  });

  it('rejects malformed entries, duplicates, too many metrics and out-of-range floors', () => {
    expect(messages(parseCriteria({ pos: 'ST', weights: 'np_goals' }))[0]).toMatch(/not metric_id/);
    expect(messages(parseCriteria({ pos: 'ST', weights: 'np_goals:1,np_goals:2' }))[0]).toMatch(
      /twice/,
    );
    const seven = 'np_goals:1,np_shots:1,npxg:1,xa:1,key_passes:1,assists:1,box_touches:1';
    expect(messages(parseCriteria({ pos: 'ST', weights: seven }))[0]).toMatch(/limit is 6/);
    expect(messages(parseCriteria({ pos: 'ST', min: 'np_goals:100' }))[0]).toMatch(/0 to 99/);
    expect(messages(parseCriteria({ pos: 'ST', min: 'np_goals:0' }))).toEqual([]);
  });

  it('allows sort=score only with weights', () => {
    expect(parseCriteria({ pos: 'ST', min: 'np_goals:50', sort: 'score' }).problems).toHaveLength(
      1,
    );
    expect(parseCriteria({ pos: 'ST', weights: 'np_goals:1', sort: 'score' }).problems).toEqual([]);
  });

  it('a lower-is-better metric is accepted like any other', () => {
    expect(parseCriteria({ pos: 'DM_CM', weights: 'fouls_committed:2' }).problems).toEqual([]);
  });
});
