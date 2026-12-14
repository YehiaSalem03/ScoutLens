import type { PlayerSearchRow } from '@/lib/api';

export interface SpotlightPlayer {
  row: PlayerSearchRow;
  /** Non-penalty goals in the season, or null when the row does not carry the figure. */
  goals: number | null;
}

const GOALS_METRIC = 'np_goals';

function goalsOf(row: PlayerSearchRow): number | null {
  const total = row.key_metrics.find((m) => m.metric_id === GOALS_METRIC)?.total;
  return typeof total === 'number' && Number.isFinite(total) ? Math.round(total) : null;
}

/**
 * The few players Home puts on the board: most non-penalty goals first. The search ranks by the
 * metric's percentile within a position, so the rows are re-ordered by the goal count they carry;
 * a row without the figure keeps its search position behind those that have it. One row per player.
 */
export function pickSpotlight(rows: readonly PlayerSearchRow[], count = 3): SpotlightPlayer[] {
  const seen = new Set<number>();
  const players = rows
    .filter((row) => !seen.has(row.player_id) && seen.add(row.player_id))
    .map((row) => ({ row, goals: goalsOf(row) }));
  const known = players.filter((p) => p.goals !== null).sort((a, b) => b.goals! - a.goals!);
  const unknown = players.filter((p) => p.goals === null);
  return [...known, ...unknown].slice(0, count);
}
