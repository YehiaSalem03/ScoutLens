/**
 * The season played again and again, every match drawn from the chances both sides made. Pure and
 * seeded, so the server and the browser get the same seasons from the same seed.
 */
import type { MatchOutcome, MatchSummary } from '@/lib/api';

/** Everyone's first run, so every visitor and every shared card shows the same number. */
export const FIRST_SEED = 1;

/**
 * A season small enough to keep with the route's script. `games` holds four whole numbers a match:
 * the home club and the away club as places in `ids`, then the chances of a home win and of a draw
 * in thousandths.
 */
export interface PackedSeason {
  ids: number[];
  names: string[];
  games: number[];
}

export interface SeasonClub {
  teamId: number;
  name: string;
  /** Seasons the club finished first in. */
  titles: number;
  /** Mean points a season. */
  points: number;
}

export interface PlayedSeasons {
  /** Most titles first, then most points. */
  clubs: SeasonClub[];
  /** The champion of each season, in the order they were played. */
  champions: number[];
}

/** Null unless every match has its chances: a season with matches missing is another season. */
export function packSeason(
  outcomes: readonly MatchOutcome[],
  matches: readonly MatchSummary[],
): PackedSeason | null {
  const names = new Map(
    matches.flatMap((m) => [m.home, m.away]).map((team) => [team.team_id, team.name]),
  );
  const ids = [...new Set(outcomes.flatMap((o) => [o.home_team_id, o.away_team_id]))].sort(
    (a, b) => a - b,
  );
  if (!outcomes.length || outcomes.length !== matches.length) return null;
  if (ids.some((id) => !names.has(id))) return null;

  const at = new Map(ids.map((id, i) => [id, i]));
  const games: number[] = [];
  for (const o of [...outcomes].sort((a, b) => a.match_id - b.match_id)) {
    if (o.p_home === null || o.p_draw === null) return null;
    const home = Math.round(o.p_home * 1000);
    // Rounding both up must not leave the away side less than no chance.
    const draw = Math.min(Math.round(o.p_draw * 1000), 1000 - home);
    games.push(at.get(o.home_team_id)!, at.get(o.away_team_id)!, home, draw);
  }
  return { ids, names: ids.map((id) => names.get(id)!), games };
}

/** Mulberry32: tiny, and the same numbers from a seed in every JavaScript engine. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clubs level on points at the top draw lots for the title. */
export function playSeasons(season: PackedSeason, seed: number, n = 1000): PlayedSeasons {
  const { ids, names, games } = season;
  const random = generator(seed);
  const points = new Array<number>(ids.length);
  const titles = new Array<number>(ids.length).fill(0);
  const totals = new Array<number>(ids.length).fill(0);
  const champions: number[] = [];

  for (let run = 0; run < n; run += 1) {
    points.fill(0);
    for (let i = 0; i < games.length; i += 4) {
      const home = games[i]!;
      const away = games[i + 1]!;
      const roll = random() * 1000;
      if (roll < games[i + 2]!) points[home]! += 3;
      else if (roll < games[i + 2]! + games[i + 3]!) {
        points[home]! += 1;
        points[away]! += 1;
      } else points[away]! += 3;
    }
    let best = -1;
    let level: number[] = [];
    for (let club = 0; club < ids.length; club += 1) {
      const got = points[club]!;
      totals[club]! += got;
      if (got > best) {
        best = got;
        level = [club];
      } else if (got === best) level.push(club);
    }
    const champion = level.length > 1 ? level[Math.floor(random() * level.length)]! : level[0]!;
    titles[champion]! += 1;
    champions.push(ids[champion]!);
  }

  const clubs = ids
    .map((teamId, i) => ({
      teamId,
      name: names[i]!,
      titles: titles[i]!,
      points: totals[i]! / n,
    }))
    .sort((a, b) => b.titles - a.titles || b.points - a.points);
  return { clubs, champions };
}
