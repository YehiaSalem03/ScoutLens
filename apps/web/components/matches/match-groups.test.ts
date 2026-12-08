import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { groupByWeek, teamsOf, weekStart } from './match-groups';

const m = (id: number, date: string, h: number, a: number): MatchSummary =>
  ({
    match_id: id,
    comp_season: '2/27',
    match_date: date,
    stage: null,
    home: { team_id: h, name: `T${h}` },
    away: { team_id: a, name: `T${a}` },
    home_score: 1,
    away_score: 0,
  }) as MatchSummary;

describe('match groups', () => {
  it('finds the Monday of a week, including Sundays', () => {
    expect(weekStart('2015-08-08')).toBe('2015-08-03'); // Saturday
    expect(weekStart('2015-08-09')).toBe('2015-08-03'); // Sunday
    expect(weekStart('2015-08-10')).toBe('2015-08-10'); // Monday
  });

  it('groups newest week first and filters by team (home or away)', () => {
    const all = [m(1, '2015-08-08', 1, 2), m(2, '2015-08-09', 3, 4), m(3, '2015-08-15', 2, 3)];
    expect(groupByWeek(all, null).map((g) => [g.week, g.matches.map((x) => x.match_id)])).toEqual([
      ['2015-08-10', [3]],
      ['2015-08-03', [1, 2]],
    ]);
    expect(groupByWeek(all, 2).flatMap((g) => g.matches.map((x) => x.match_id))).toEqual([3, 1]);
    expect(teamsOf(all).map((t) => t.team_id)).toEqual([1, 2, 3, 4]);
  });
});
