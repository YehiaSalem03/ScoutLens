import { describe, expect, it } from 'vitest';
import type { LeagueTable } from '@/lib/api';
import { leagueStory } from './league-story';

const row = (team_id: number, name: string, points_left: number) =>
  ({
    team_id,
    name,
    points_left,
    rank: team_id,
    pts: 50,
    xpts: 50 + points_left,
  }) as LeagueTable['rows'][number];

describe('leagueStory', () => {
  it('picks the biggest over-performer and the biggest under-performer', () => {
    const story = leagueStory([
      row(1, 'Leicester', -15.2),
      row(2, 'Villa', 12.4),
      row(3, 'Spurs', 1),
    ]);
    expect(story?.over.row.name).toBe('Leicester');
    expect(story?.over.points).toBeCloseTo(15.2);
    expect(story?.under?.row.name).toBe('Villa');
    expect(story?.under?.points).toBeCloseTo(12.4);
  });

  it('has no under-performer when everyone is at or above expectation', () => {
    const story = leagueStory([row(1, 'Leicester', -15.2), row(2, 'Spurs', -3)]);
    expect(story?.under).toBeNull();
  });

  it('has no story when nobody is clearly above expectation', () => {
    expect(leagueStory([row(1, 'A', 0.01), row(2, 'B', 4)])).toBeNull();
    expect(leagueStory([])).toBeNull();
  });
});
