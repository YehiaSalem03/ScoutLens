/** The title race, match by match: the top five and when Leicester went clear for good. Pure. */
import type { MatchSummary } from '@/lib/api';
import { LEICESTER } from './cast';

/** Where the race stops for the question: Leicester have to be behind here. */
export const HALFWAY = 20;
const LANES = 5;

export interface RaceClub {
  teamId: number;
  name: string;
  /** Points after the club's 1st, 2nd and every later match. */
  points: number[];
  /** Place among the five after each match, from 1. */
  places: number[];
}

export interface TitleRace {
  /** The five at the top at the end, champions first. */
  clubs: RaceClub[];
  /** The first match after which Leicester led and were never caught. */
  topForGood: number;
}

interface Tally {
  teamId: number;
  name: string;
  points: number[];
  difference: number[];
  goals: number[];
}

/** Each club's running totals, over its own matches in date order. */
function tallies(matches: readonly MatchSummary[]): Tally[] {
  const table = new Map<number, Tally>();
  const played = matches
    .filter((m) => m.home_score !== null && m.away_score !== null)
    .sort((a, b) => a.match_date.localeCompare(b.match_date) || a.match_id - b.match_id);
  for (const m of played) {
    const sides = [
      [m.home, m.home_score!, m.away_score!],
      [m.away, m.away_score!, m.home_score!],
    ] as const;
    for (const [team, scored, conceded] of sides) {
      const club = table.get(team.team_id) ?? {
        teamId: team.team_id,
        name: team.name,
        points: [],
        difference: [],
        goals: [],
      };
      const got = scored > conceded ? 3 : scored === conceded ? 1 : 0;
      club.points.push((club.points.at(-1) ?? 0) + got);
      club.difference.push((club.difference.at(-1) ?? 0) + scored - conceded);
      club.goals.push((club.goals.at(-1) ?? 0) + scored);
      table.set(team.team_id, club);
    }
  }
  return [...table.values()];
}

/** The table after each club's match at `i`: points, then goal difference, then goals. */
const standings = (clubs: readonly Tally[], i: number) =>
  [...clubs].sort(
    (a, b) =>
      b.points[i]! - a.points[i]! ||
      b.difference[i]! - a.difference[i]! ||
      b.goals[i]! - a.goals[i]!,
  );

/** Null unless there is a race to tell: Leicester behind at halfway and first at the end. */
export function titleRace(matches: readonly MatchSummary[]): TitleRace | null {
  const clubs = tallies(matches);
  const length = clubs[0]?.points.length ?? 0;
  if (length <= HALFWAY || clubs.some((c) => c.points.length !== length)) return null;

  const tables = Array.from({ length }, (_, i) => standings(clubs, i));
  const five = tables[length - 1]!.slice(0, LANES);
  const led = tables.map((table) => table[0]!.teamId === LEICESTER);
  const halfway = tables[HALFWAY - 1]![0]!;
  // The leader at halfway must be one of the lanes, or the race would show the wrong one.
  if (!led[length - 1] || led[HALFWAY - 1] || !five.includes(halfway)) return null;

  const lanes = tables.map((table) => table.filter((c) => five.includes(c)));
  return {
    clubs: five.map((c) => ({
      teamId: c.teamId,
      name: c.name,
      points: c.points,
      places: lanes.map((lane) => lane.indexOf(c) + 1),
    })),
    topForGood: led.lastIndexOf(false) + 2,
  };
}

/** How many matches later the two wrong answers are. */
const LATER = [0, 5, 10] as const;

/** The three answers on offer: the true one and two later; null when the season ends first. */
export function raceChoices({ clubs, topForGood }: TitleRace): number[] | null {
  const choices = LATER.map((later) => topForGood + later);
  return choices.at(-1)! <= clubs[0]!.points.length ? choices : null;
}
