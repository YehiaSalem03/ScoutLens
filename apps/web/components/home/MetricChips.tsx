'use client';

/** The small figures of a row: the weighted score and the percentile chips. */
import type { PlayerSearchRow } from '@/lib/api';
import { Fill } from '@/components/motion/Fill';
import { Tooltip } from '@/components/ui/Tooltip';
import { strings } from '@/lib/strings';
import { metricFigure, type RowMetric } from './result-row';

type Matched = PlayerSearchRow['matched'][number];

/** The weighted score of a scored search, with the matched metrics on hover and keyboard focus. */
export function ScoreFigure({ row }: { row: PlayerSearchRow }) {
  if (row.score === null) return <span className="text-chalk-2">{strings.home.noPercentile}</span>;
  const score = Math.round(row.score);
  return (
    <Tooltip
      content={
        <>
          {row.matched.map((m) => (
            <span key={m.metric_id} className="block">
              {strings.home.score.matched(m.label, Math.round(m.percentile), m.weight, m.min)}
            </span>
          ))}
        </>
      }
    >
      <span
        tabIndex={0}
        role="img"
        aria-label={strings.home.score.aria(score)}
        className="num inline-block cursor-default font-semibold text-chalk"
      >
        {score}
      </span>
    </Tooltip>
  );
}

/** One matched metric of a scored search as its percentile number, like a key-metric chip. */
export function MatchedChip({ matched }: { matched: Matched }) {
  const text = strings.home.score.matched(
    matched.label,
    Math.round(matched.percentile),
    matched.weight,
    matched.min,
  );
  return (
    <Tooltip content={<span className="block font-medium">{text}</span>}>
      <span
        tabIndex={0}
        role="img"
        aria-label={text}
        className="num relative inline-flex min-w-9 cursor-default justify-center rounded-token bg-slate-2 px-1.5 py-0.5 text-sm text-chalk"
      >
        {Math.round(matched.percentile)}
        <Fill
          animate
          pct={matched.percentile}
          className="absolute inset-x-0 bottom-0 block h-0.5 rounded-token bg-magnet-blue"
        />
      </span>
    </Tooltip>
  );
}

/** One key metric as its percentile number: the name and figure show on hover and keyboard focus. */
export function KeyMetricChip({ metric }: { metric: RowMetric }) {
  const known = metric.percentile !== null;
  const text = known ? String(Math.round(metric.percentile ?? 0)) : strings.home.noPercentile;
  const figure = metricFigure(metric);
  return (
    <Tooltip
      content={
        <>
          <span className="block font-medium">{metric.label}</span>
          {figure && <span className="block text-chalk-2">{figure}</span>}
        </>
      }
    >
      <span
        tabIndex={0}
        role="img"
        aria-label={`${metric.label}: ${
          known ? strings.profile.percentile(metric.percentile ?? 0) : strings.home.noPercentile
        }`}
        className="num relative inline-flex min-w-9 cursor-default justify-center rounded-token bg-slate-2 px-1.5 py-0.5 text-sm text-chalk"
      >
        {text}
        <Fill
          animate
          pct={metric.percentile ?? 0}
          className="absolute inset-x-0 bottom-0 block h-0.5 rounded-token bg-magnet-blue"
        />
      </span>
    </Tooltip>
  );
}
