import type { Card } from '@scoutlens/shared';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatPer90 } from '@/lib/format';
import { strings } from '@/lib/strings';
import { MetricBar } from './MetricBar';

interface Highlight {
  metricId: string;
  label: string;
  unit: string;
  percentile: number;
  per90: number | null;
  direction: 'strength' | 'weakness';
}

/** Narrow the loose kpi records; a malformed one is dropped, not rendered as NaN. */
export function readHighlights(card: Card): Highlight[] {
  return card.kpis.flatMap((k) =>
    typeof k.metric_id === 'string' &&
    typeof k.label === 'string' &&
    typeof k.percentile === 'number' &&
    (k.direction === 'strength' || k.direction === 'weakness')
      ? [
          {
            metricId: k.metric_id,
            label: k.label,
            unit: typeof k.unit === 'string' ? k.unit : '',
            percentile: k.percentile,
            per90: typeof k.per90 === 'number' ? k.per90 : null,
            direction: k.direction,
          },
        ]
      : [],
  );
}

function Column({ title, rows }: { title: string; rows: Highlight[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-base font-semibold">{title}</h3>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.metricId}>
            <MetricBar
              tone={r.direction === 'weakness' ? 'weak' : 'normal'}
              label={r.label}
              percentile={r.percentile}
              display={r.per90 === null ? undefined : formatPer90(r.per90, r.unit)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Highlights (server component, deterministic): strengths and weaknesses by polarity, straight
 * from the `highlights` card. A card with no data shows the API's own reason, so a small pool or
 * a player under the minutes bar is explained rather than left blank.
 */
export function HighlightCards({
  card,
  failed,
  bare = false,
}: {
  card: Card | null;
  failed: boolean;
  /** No frame: the printed report sets sections apart by spacing alone. */
  bare?: boolean;
}) {
  const title = strings.profile.highlightsTitle;
  return (
    <section
      aria-labelledby="highlights-title"
      className={bare ? undefined : 'rounded-board border border-line bg-slate p-4'}
    >
      <h2 id="highlights-title" className="text-xl">
        {title}
      </h2>
      <div className="mt-3">
        {failed || !card ? (
          <div role="alert" className="text-sm">
            <p className="font-medium text-danger">{strings.profile.cardFailedTitle}</p>
            <p className="text-chalk-2">{strings.profile.cardFailedBody}</p>
          </div>
        ) : !card.has_data ? (
          <EmptyState>{card.empty_reason ?? strings.card.noData}</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Column
              title={strings.profile.strengths}
              rows={readHighlights(card).filter((h) => h.direction === 'strength')}
            />
            <Column
              title={strings.profile.weaknesses}
              rows={readHighlights(card).filter((h) => h.direction === 'weakness')}
            />
          </div>
        )}
      </div>
      {card?.has_data && (
        <a
          href="#card-key_metrics_table"
          className="mt-3 inline-block text-base text-chalk underline hover:no-underline"
        >
          {strings.profile.seeEvidence}
        </a>
      )}
    </section>
  );
}
