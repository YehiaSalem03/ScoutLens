/** What a row of the results table says about its player: keys, links and figures. */
import type { PlayerSearchRow } from '@/lib/api';
import { formatPer90 } from '@/lib/format';
import { strings } from '@/lib/strings';

/** Key metrics shown per row: the full set is on the profile; the table needs a glance. */
export const ROW_METRICS = 3;

export type RowMetric = PlayerSearchRow['key_metrics'][number];

export const rowKey = (row: PlayerSearchRow) => `${row.player_id}|${row.comp_season}`;

/** The compare link for the selected rows; `comp` is only pinned when they all share one. */
export function compareHref(rows: readonly PlayerSearchRow[]): string {
  const ids = [...new Set(rows.map((r) => r.player_id))];
  const comps = new Set(rows.map((r) => r.comp_season));
  const comp = comps.size === 1 ? `&comp=${encodeURIComponent([...comps][0] ?? '')}` : '';
  return `/compare?ids=${ids.join(',')}${comp}`;
}

/** A season total: whole counts as integers, model totals (xG, xA, xT) to one decimal. */
function formatTotal(total: number): string {
  return Number.isInteger(total) ? String(total) : total.toFixed(1);
}

/**
 * The metric's own figures, shown with its percentile: the season total first, then the rate
 * ("11 total · 0.55 per 90"), or "78.0%" for a rate metric.
 */
export function metricFigure(m: RowMetric): string | undefined {
  if (m.per90 !== null && m.unit !== '%') {
    const rate = formatPer90(m.per90, m.unit);
    return m.total !== null ? strings.home.totalAndRate(formatTotal(m.total), rate) : rate;
  }
  if (m.per90 !== null) return formatPer90(m.per90, m.unit);
  if (m.total !== null) return formatPer90(m.total, m.unit || '%');
  return undefined;
}

/**
 * The metric bars of a row: the metric the list is sorted by comes first (it is why the row is
 * where it is), then the position's key metrics without it, so no bar appears twice. A sort that
 * is already one of the key metrics is lifted out of them; an older response with no
 * `sort_metric` still finds it there.
 */
export function rowMetrics(
  row: PlayerSearchRow,
  sort: string,
  limit = ROW_METRICS,
): { sorted: RowMetric | null; rest: RowMetric[] } {
  const sorted = row.sort_metric ?? row.key_metrics.find((m) => m.metric_id === sort) ?? null;
  const rest = row.key_metrics.filter((m) => m.metric_id !== sorted?.metric_id).slice(0, limit);
  return { sorted, rest };
}

export function profileHref(row: PlayerSearchRow): string {
  return `/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`;
}

/** The metric a compact row leads with: the sorted one, else the position's first key metric. */
export function leadOf(row: PlayerSearchRow, sort: string): RowMetric | null {
  const { sorted, rest } = rowMetrics(row, sort, ROW_METRICS + 1);
  return sorted ?? rest[0] ?? null;
}

/** A compact figure on the chosen basis: the season total or the rate, on one line. */
export function compactFigure(m: RowMetric, basis: 'total' | 'per90'): string | undefined {
  if (m.unit === '%') {
    const value = m.per90 ?? m.total;
    return value === null ? undefined : formatPer90(value, '%');
  }
  if (basis === 'total' && m.total !== null)
    return strings.home.compact.total(formatTotal(m.total));
  if (m.per90 !== null) return formatPer90(m.per90, m.unit);
  return m.total === null ? undefined : strings.home.compact.total(formatTotal(m.total));
}
