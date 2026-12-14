import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { datesOf, formatDay, groupByGameweek, teamsOf, winnerOf } from './match-groups';

const m = (
  id: number,
  date: string,
  h: number,
  a: number,
  week: number | null = null,
): MatchSummary =>
  ({
    match_id: id,
    comp_season: '2/27',
    match_date: date,
    stage: null,
    match_week: week,
    home: { team_id: h, name: `T${h}` },
    away: { team_id: a, name: `T${a}` },
    home_score: 1,
    away_score: 0,
  }) as MatchSummary;

describe('match groups', () => {
  it('groups by official gameweek, latest first, with no-gameweek matches last', () => {
    const all = [
      m(1, '2015-08-08', 1, 2, 1),
      m(2, '2015-08-09', 3, 4, 1),
      m(3, '2015-08-15', 2, 3, 2),
      m(4, '2015-08-16', 1, 4, null),
    ];
    expect(
      groupByGameweek(all, null).map((g) => [g.week, g.matches.map((x) => x.match_id)]),
    ).toEqual([
      [2, [3]],
      [1, [1, 2]],
      [null, [4]],
    ]);
    expect(groupByGameweek(all, 2).flatMap((g) => g.matches.map((x) => x.match_id))).toEqual([
      3, 1,
    ]);
    expect(teamsOf(all).map((t) => t.team_id)).toEqual([1, 2, 3, 4]);
  });

  it('keeps a postponed game in its gameweek and flags its date as late', () => {
    const group = groupByGameweek(
      [m(1, '2015-09-12', 1, 2, 5), m(2, '2015-09-13', 3, 4, 5), m(3, '2016-01-20', 5, 6, 5)],
      null,
    )[0]!;
    expect(group.matches).toHaveLength(3);
    const dates = datesOf(group);
    expect(dates.from).toBe('2015-09-12');
    expect(dates.to).toBe('2015-09-13');
    expect([...dates.late]).toEqual([3]);
  });
});

describe('fixture strip helpers', () => {
  it('names the day the way a fixture list does', () => {
    expect(formatDay('2015-08-08')).toBe('Sat 8 Aug');
  });

  it('finds the winner, and none for a draw or an unrecorded score', () => {
    expect(winnerOf({ home_score: 2, away_score: 1 })).toBe('home');
    expect(winnerOf({ home_score: 0, away_score: 3 })).toBe('away');
    expect(winnerOf({ home_score: 1, away_score: 1 })).toBeNull();
    expect(winnerOf({ home_score: null, away_score: null })).toBeNull();
  });
});
