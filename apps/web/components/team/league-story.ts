import type { LeagueTable } from '@/lib/api';

type Row = LeagueTable['rows'][number];

/** Within this many points of expectation a team is "in line"; it is not worth a headline. */
const LEVEL = 0.05;

export interface LeagueStory {
  /** The team that won the most points above what its chances were worth. */
  over: { row: Row; points: number };
  /** The team furthest below its expectation, when one is clearly below. */
  under: { row: Row; points: number } | null;
}

/**
 * The one league story the Home hero and the Teams page open on. `points_left` is xPts - Pts, so
 * over-performance is its negative; the story is the largest over-performer and the largest
 * under-performer. Null when no team is clearly above its expectation.
 */
export function leagueStory(rows: readonly Row[]): LeagueStory | null {
  let over: Row | null = null;
  let under: Row | null = null;
  for (const r of rows) {
    if (over === null || -r.points_left > -over.points_left) over = r;
    if (under === null || -r.points_left < -under.points_left) under = r;
  }
  if (over === null || -over.points_left <= LEVEL) return null;
  const below = under !== null && -under.points_left < -LEVEL ? under : null;
  return {
    over: { row: over, points: -over.points_left },
    under: below ? { row: below, points: below.points_left } : null,
  };
}
