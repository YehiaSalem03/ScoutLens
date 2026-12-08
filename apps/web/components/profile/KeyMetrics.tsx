'use client';

import type { Card } from '@scoutlens/shared';
import { PercentileBar } from '@/components/pitch/PercentileBar';
import { formatPer90 } from '@/lib/format';
import { strings } from '@/lib/strings';

interface MetricRow {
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
function figure(r: MetricRow): string {
  if (r.per90 !== null) return formatPer90(r.per90, r.unit || 'per 90');
  if (r.total !== null) return `${r.total.toFixed(1)}${r.unit}`;
  return strings.profile.notAvailable;
}

/** Key metrics: the raw figure beside its percentile in the position group. */
export function KeyMetricsVisual({ card }: { card: Card }) {
  const rows = readMetricRows(card);
  return (
    <ul className="space-y-2" aria-label={card.title}>
      {rows.map((r) => (
        <li key={r.id}>
          <PercentileBar label={r.label} percentile={r.percentile} display={figure(r)} />
        </li>
      ))}
    </ul>
  );
}
