import type { MatchSummary } from '@/lib/api';

export interface MatchGroup {
  /** The official gameweek, or null for matches the source gave no gameweek. */
  week: number | null;
  matches: MatchSummary[];
}

/**
 * Groups matches by the official gameweek, the latest gameweek first; matches with no gameweek
 * come last in one group. A postponed game sits in its official gameweek, not where it was
 * played, so a group can hold dates months apart (see `datesOf`).
 */
export function groupByGameweek(
  matches: readonly MatchSummary[],
  teamId: number | null,
): MatchGroup[] {
  const byWeek = new Map<number | null, MatchSummary[]>();
  for (const m of matches) {
    if (teamId !== null && m.home.team_id !== teamId && m.away.team_id !== teamId) continue;
    const week = m.match_week ?? null;
    byWeek.set(week, [...(byWeek.get(week) ?? []), m]);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : b - a))
    .map(([week, list]) => ({ week, matches: list }));
}

const DAY_MS = 86_400_000;
/** A match this many days from the gameweek's middle date was played outside its normal slot. */
export const OUTLIER_DAYS = 14;

const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;

/**
 * The dates of a gameweek's group: the span the games were played over, and which matches were
 * played well away from it (postponed games), so the row can show their real date in full.
 */
export function datesOf(group: MatchGroup): {
  from: string;
  to: string;
  late: ReadonlySet<number>;
} {
  const days = group.matches.map((m) => dayNumber(m.match_date)).sort((a, b) => a - b);
  const middle = days[Math.floor(days.length / 2)] ?? 0;
  const late = new Set<number>();
  const normal: string[] = [];
  for (const m of group.matches) {
    if (Math.abs(dayNumber(m.match_date) - middle) > OUTLIER_DAYS) late.add(m.match_id);
    else normal.push(m.match_date);
  }
  normal.sort();
  return { from: normal[0] ?? '', to: normal.at(-1) ?? '', late };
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
export function formatDate(iso: string): string {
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

/** "Tue 12 Jan 2016" from an ISO date: a game played well outside its gameweek's dates. */
export function formatDayYear(iso: string): string {
  return `${formatDay(iso)} ${iso.slice(0, 4)}`;
}

/** Who won: the side with more goals, or null for a draw or a match with no recorded score. */
export function winnerOf(
  m: Pick<MatchSummary, 'home_score' | 'away_score'>,
): 'home' | 'away' | null {
  if (m.home_score === null || m.away_score === null || m.home_score === m.away_score) return null;
  return m.home_score > m.away_score ? 'home' : 'away';
}
