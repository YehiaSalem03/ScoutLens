import { describe, expect, it } from 'vitest';
import type { MatchOutcome, MatchSummary } from '@/lib/api';
import { packSeason, playSeasons } from './seasons';

/** A double round robin of made-up clubs; `chances` says what the home side of a match can expect. */
function league(clubs: number, chances: (home: number, away: number) => [number, number]) {
  const matches: MatchSummary[] = [];
  const outcomes: MatchOutcome[] = [];
  for (let home = 1; home <= clubs; home += 1) {
    for (let away = 1; away <= clubs; away += 1) {
      if (home === away) continue;
      const match_id = home * 100 + away;
      const [p_home, p_draw] = chances(home, away);
      matches.push({
        match_id,
        home: { team_id: home, name: `Club ${home}` },
        away: { team_id: away, name: `Club ${away}` },
      } as MatchSummary);
      outcomes.push({
        match_id,
        home_team_id: home,
        away_team_id: away,
        p_home,
        p_draw,
        p_away: 1 - p_home - p_draw,
      });
    }
  }
  return { matches, outcomes };
}

const even = () => [0.4, 0.25] as [number, number];

function packed(clubs: number, chances = even as Parameters<typeof league>[1]) {
  const { outcomes, matches } = league(clubs, chances);
  return packSeason(outcomes, matches)!;
}

describe('packSeason', () => {
  it('keeps a full league under 8 KB of whole numbers', () => {
    const season = packed(20, () => [0.4567, 0.2512]);
    expect(season.games).toHaveLength(380 * 4);
    expect(season.games.every(Number.isInteger)).toBe(true);
    expect(JSON.stringify(season).length).toBeLessThan(8 * 1024);
  });

  it('never gives the away side less than no chance', () => {
    const season = packed(2, () => [0.7995, 0.2005]);
    expect(season.games.slice(2, 4)).toEqual([800, 200]);
  });

  it('is null when a match has no chances, or is not there', () => {
    const { outcomes, matches } = league(3, even);
    expect(packSeason([], [])).toBeNull();
    expect(packSeason(outcomes.slice(1), matches)).toBeNull();
    outcomes[0]!.p_home = null;
    expect(packSeason(outcomes, matches)).toBeNull();
  });
});

describe('playSeasons', () => {
  it('plays the same seasons from the same seed and others from the next', () => {
    const season = packed(4);
    expect(playSeasons(season, 7)).toEqual(playSeasons(season, 7));
    expect(playSeasons(season, 8).champions).not.toEqual(playSeasons(season, 7).champions);
  });

  it('counts a champion for every season and the titles from them', () => {
    const { clubs, champions } = playSeasons(packed(4), 1, 200);
    expect(champions).toHaveLength(200);
    for (const club of clubs)
      expect(champions.filter((id) => id === club.teamId)).toHaveLength(club.titles);
  });

  it('follows the chances: a side that always wins always wins the league', () => {
    const season = packed(4, (home, away) => (home === 1 ? [1, 0] : away === 1 ? [0, 0] : even()));
    const [first] = playSeasons(season, 1, 50).clubs;
    expect(first).toEqual({ teamId: 1, name: 'Club 1', titles: 50, points: 18 });
  });

  it('draws lots between clubs level on points', () => {
    const { clubs } = playSeasons(
      packed(3, () => [0, 1]),
      1,
    );
    expect(clubs.map((c) => c.points)).toEqual([4, 4, 4]);
    for (const club of clubs) {
      expect(club.titles).toBeGreaterThan(280);
      expect(club.titles).toBeLessThan(390);
    }
  });
});
