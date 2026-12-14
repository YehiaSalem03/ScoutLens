import type { MatchSummary } from '@/lib/api';

/** Monday (UTC) of the week containing an ISO date, as YYYY-MM-DD. */
export function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export interface MatchGroup {
  /** Monday of the week, YYYY-MM-DD. */
  week: string;
  matches: MatchSummary[];
}

/**
 * Groups matches by calendar week, newest week first. The API carries no matchweek number, so a
 * week (Monday to Sunday) stands in for it; a league round played across a weekend lands in one group.
 */
export function groupByWeek(matches: readonly MatchSummary[], teamId: number | null): MatchGroup[] {
  const byWeek = new Map<string, MatchSummary[]>();
  for (const m of matches) {
    if (teamId !== null && m.home.team_id !== teamId && m.away.team_id !== teamId) continue;
    const week = weekStart(m.match_date);
    byWeek.set(week, [...(byWeek.get(week) ?? []), m]);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([week, list]) => ({ week, matches: list }));
}

/** Distinct teams across the matches, by name. */
export function teamsOf(matches: readonly MatchSummary[]): { team_id: number; name: string }[] {
  const seen = new Map<number, string>();
  for (const m of matches) {
    seen.set(m.home.team_id, m.home.name);
    seen.set(m.away.team_id, m.away.name);
  }
  return [...seen.entries()]
    .map(([team_id, name]) => ({ team_id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "15 Aug 2015" from an ISO date. */
export function formatWeek(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Sat 15 Aug" from an ISO date: the day a fixture strip leads with. */
export function formatDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** Who won: the side with more goals, or null for a draw or a match with no recorded score. */
export function winnerOf(
  m: Pick<MatchSummary, 'home_score' | 'away_score'>,
): 'home' | 'away' | null {
  if (m.home_score === null || m.away_score === null || m.home_score === m.away_score) return null;
  return m.home_score > m.away_score ? 'home' : 'away';
}
