import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { LEICESTER } from './cast';
import { raceChoices, titleRace } from './race';

const RIVAL = 1;
const OTHERS = [2, 3, 4, 5];

/**
 * Made-up matches: each week every club meets a side of its own from outside the race, so its
 * results are whatever the test says. A club's results are a W, D or L a week.
 */
function season(results: Record<number, string>): MatchSummary[] {
  return Object.entries(results).flatMap(([id, weeks]) =>
    [...weeks].map((result, week) => {
      const club = Number(id);
      return {
        match_id: club * 1000 + week,
        match_date: new Date(Date.UTC(2015, 7, 1 + 7 * week)).toISOString().slice(0, 10),
        home: { team_id: club, name: `Club ${club}` },
        away: { team_id: club + 100, name: `Side ${club}` },
        home_score: result === 'W' ? 2 : result === 'D' ? 1 : 0,
        away_score: result === 'L' ? 2 : result === 'D' ? 1 : 0,
      } as MatchSummary;
    }),
  );
}

/** The rival has 40 to Leicester's 32 at 20; Leicester pass them at 23 and stay ahead. */
const RESULTS = {
  [LEICESTER]: 'W'.repeat(6) + 'D'.repeat(14) + 'W'.repeat(6),
  [RIVAL]: 'W'.repeat(10) + 'D'.repeat(10) + 'LLLLDD',
  // Too few defeats for any side they meet to reach the top five.
  ...Object.fromEntries(OTHERS.map((id) => [id, 'W'.repeat(id) + 'D'.repeat(26 - id)])),
};
const matches = (change: Record<number, string> = {}) => season({ ...RESULTS, ...change });

describe('titleRace', () => {
  it('gives the top five at the end, match by match, and when the lead was for good', () => {
    const race = titleRace(matches())!;
    expect(race.clubs.map((c) => c.teamId).slice(0, 2)).toEqual([LEICESTER, RIVAL]);
    expect(race.clubs).toHaveLength(5);
    const [ours, theirs] = race.clubs;
    expect([ours!.points[19], theirs!.points[19]]).toEqual([32, 40]);
    expect(ours!.points.at(-1)).toBe(50);
    expect(race.topForGood).toBe(23);
    expect([theirs!.places[19], ours!.places.at(-1)]).toEqual([1, 1]);
    expect(ours!.places[21]).not.toBe(1);
    expect(ours!.places.slice(22).every((place) => place === 1)).toBe(true);
  });

  it('is the same whatever order the matches come in', () => {
    expect(titleRace([...matches()].reverse())).toEqual(titleRace(matches()));
  });

  it('is null when Leicester are not behind at halfway, or not first at the end', () => {
    expect(titleRace(matches({ [LEICESTER]: 'W'.repeat(26) }))).toBeNull();
    expect(titleRace(matches({ [RIVAL]: 'W'.repeat(26) }))).toBeNull();
  });

  it('is null for a short season, or clubs with different numbers of matches', () => {
    expect(titleRace([])).toBeNull();
    expect(titleRace(matches().slice(1))).toBeNull();
  });
});

describe('raceChoices', () => {
  it('offers the true match and two later, or nothing once the season would end first', () => {
    const race = titleRace(matches())!;
    expect(raceChoices(race)).toBeNull();
    expect(raceChoices({ ...race, topForGood: 16 })).toEqual([16, 21, 26]);
  });
});
