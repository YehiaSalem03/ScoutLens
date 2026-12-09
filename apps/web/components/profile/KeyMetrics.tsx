'use client';

import type { Card } from '@scoutlens/shared';
import { PercentileBar } from '@/components/ui/PercentileBar';
import { figure, readMetricRows } from './metric-rows';

export { readMetricRows };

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
