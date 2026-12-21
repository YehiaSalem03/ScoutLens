'use client';

import type { Card } from '@scoutlens/shared';
import { strings } from '@/lib/strings';
import { MetricBar } from './MetricBar';
import { figure, readMetricRows } from './metric-rows';

/**
 * A profile panel (aerial duels and the other metrics added after the core set): the ranked metrics as
 * the shared percentile bars, and any neutral metric as a plain figure underneath. A neutral metric's
 * percentile only ranks volume, so drawing it as a bar would read a high count of lost duels as good.
 */
export function MetricPanelVisual({ card }: { card: Card }) {
  const rows = readMetricRows(card);
  const ranked = rows.filter((r) => r.polarity !== 'neutral');
  const context = rows.filter((r) => r.polarity === 'neutral');
  return (
    <div className="space-y-3">
      <ul className="space-y-2" aria-label={card.title}>
        {ranked.map((r) => (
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
      {context.length > 0 && (
        <div className="border-t border-line pt-2">
          <p
            className="text-xs uppercase tracking-wide text-chalk-2"
            title={strings.profile.panel.contextHint}
          >
            {strings.profile.panel.context}
          </p>
          <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {context.map((r) => (
              <div key={r.id} className="flex items-baseline gap-2">
                <dt className="text-chalk-2">{r.label}</dt>
                <dd className="num text-chalk">{figure(r)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
