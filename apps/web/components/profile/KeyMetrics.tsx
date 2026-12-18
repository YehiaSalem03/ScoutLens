'use client';

import type { Card } from '@scoutlens/shared';
import { useState } from 'react';
import { strings } from '@/lib/strings';
import { MetricBar } from './MetricBar';
import { figure, readMetricRows } from './metric-rows';

export { readMetricRows };

/**
 * Key metrics: the raw figure beside its percentile in the position group, with the 80% range the
 * shrinkage model supports as a line over the bar. A player under the minutes bar has only
 * estimates; they sit behind a toggle so a thin sample is never mistaken for a published figure.
 */
export function KeyMetricsVisual({ card }: { card: Card }) {
  const rows = readMetricRows(card);
  const onlyEstimates = rows.length > 0 && rows.every((r) => r.estimated);
  const [open, setOpen] = useState(false);
  const minutes = typeof card.meta['minutes'] === 'number' ? card.meta['minutes'] : null;
  const list = (
    <ul className="space-y-2" aria-label={card.title}>
      {rows.map((r) => (
        <li key={r.id}>
          <MetricBar
            label={r.label}
            percentile={r.percentile}
            display={figure(r)}
            interval={r.interval}
            animate
            reveal
          />
        </li>
      ))}
    </ul>
  );
  if (!onlyEstimates) return list;
  return (
    <div className="space-y-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="key-metrics-estimates"
        onClick={() => setOpen((v) => !v)}
        className="rounded-token border border-line-strong px-3 py-1.5 text-sm text-chalk hover:bg-slate-2"
      >
        {open ? strings.profile.estimate.hide : strings.profile.estimate.show(minutes)}
      </button>
      <div id="key-metrics-estimates" hidden={!open}>
        {list}
      </div>
    </div>
  );
}
