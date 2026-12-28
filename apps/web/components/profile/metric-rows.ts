import type { Card } from '@scoutlens/shared';
import { formatPer90 } from '@/lib/format';
import { strings } from '@/lib/strings';

export interface MetricRow {
  id: string;
  label: string;
  unit: string;
  kind: string;
  /** Catalog polarity; a `neutral` row is a figure for context, never ranked good or bad. */
  polarity: string;
  total: number | null;
  per90: number | null;
  percentile: number | null;
  /** A shrinkage estimate for a player under the minutes bar, not a published figure. */
  estimated: boolean;
  /** 80% interval of the percentile, when the shrinkage model gave one. */
  interval: { lo: number; hi: number } | null;
}

function interval(lo: number | null, hi: number | null): MetricRow['interval'] {
  return lo !== null && hi !== null && lo <= hi ? { lo, hi } : null;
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
            polarity: typeof r.polarity === 'string' ? r.polarity : 'higher_better',
            total: n(r.total),
            per90: n(r.per90),
            percentile: n(r.percentile),
            estimated: r.estimated === true,
            interval: interval(n(r.percentile_lo), n(r.percentile_hi)),
          },
        ]
      : [],
  );
}

/**
 * Rate metrics store their percentage in `total` and have no per-90 (METRICS.md). A count without a
 * per-90 belongs to a player under the minutes bar, so it is shown as the season total it is.
 */
export function figure(r: MetricRow): string {
  const text = published(r);
  return r.estimated && text !== strings.profile.notAvailable ? `~${text}` : text;
}

function published(r: MetricRow): string {
  if (r.per90 !== null) return formatPer90(r.per90, r.unit || 'per 90');
  if (r.total === null) return strings.profile.notAvailable;
  return r.kind === 'rate'
    ? `${r.total.toFixed(1)}${r.unit}`
    : strings.profile.seasonTotal(r.total);
}
