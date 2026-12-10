import type { Card } from '@scoutlens/shared';
import { formatPer90 } from '@/lib/format';
import { strings } from '@/lib/strings';

export interface MetricRow {
  id: string;
  label: string;
  unit: string;
  kind: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
}

export function readMetricRows(card: Card): MetricRow[] {
  const n = (v: unknown) => (typeof v === 'number' ? v : null);
  return card.rows.flatMap((r) =>
    typeof r.metric_id === 'string' && typeof r.label === 'string'
      ? [
          {
            id: r.metric_id,
            label: r.label,
            unit: typeof r.unit === 'string' ? r.unit : '',
            kind: typeof r.kind === 'string' ? r.kind : 'per90',
            total: n(r.total),
            per90: n(r.per90),
            percentile: n(r.percentile),
          },
        ]
      : [],
  );
}

/** Rate metrics store their percentage in `total` and have no per-90 (METRICS.md). */
export function figure(r: MetricRow): string {
  if (r.per90 !== null) return formatPer90(r.per90, r.unit || 'per 90');
  if (r.total !== null) return `${r.total.toFixed(1)}${r.unit}`;
  return strings.profile.notAvailable;
}

export interface HeadlineStat {
  id: string;
  label: string;
  /** The bare figure (no unit text): the label and hint carry the rest. */
  value: string;
  percentile: number | null;
}

/**
 * The (up to) four figures the hero strip leads with: the card's key metrics that have both a
 * figure and a percentile first, in the order the API listed them (position-specific).
 */
export function headlineStats(card: Card | null, count = 4): HeadlineStat[] {
  if (!card || !card.has_data) return [];
  const rows = readMetricRows(card).flatMap((r) => {
    const value =
      r.per90 !== null
        ? r.per90.toFixed(2)
        : r.total !== null
          ? `${r.total.toFixed(1)}${r.unit || '%'}`
          : null;
    return value === null ? [] : [{ id: r.id, label: r.label, value, percentile: r.percentile }];
  });
  const ranked = rows.filter((r) => r.percentile !== null);
  return (
    ranked.length >= count ? ranked : [...ranked, ...rows.filter((r) => r.percentile === null)]
  ).slice(0, count);
}
