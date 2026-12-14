import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { pickClassicMatch } from './classic-match';

const match = (id: number, date: string, hs: number | null, as: number | null) =>
  ({
    match_id: id,
    comp_season: '2/27',
    match_date: date,
    stage: null,
    home: { team_id: 1, name: 'Home FC' },
    away: { team_id: 2, name: 'Away FC' },
    home_score: hs,
    away_score: as,
  }) as MatchSummary;

describe('pickClassicMatch', () => {
  it('takes the match with the most goals, the later one on a tie', () => {
    const picked = pickClassicMatch([
      match(1, '2016-01-01', 1, 0),
      match(2, '2016-02-01', 3, 2),
      match(3, '2016-03-01', 4, 1),
    ]);
    expect(picked).toEqual({ id: 3, home: 'Home FC', away: 'Away FC', score: '4-1' });
  });

  it('skips matches without a final score and returns null when none is left', () => {
    expect(pickClassicMatch([match(1, '2016-01-01', null, null)])).toBeNull();
    expect(pickClassicMatch([])).toBeNull();
  });
});
