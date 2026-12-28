'use client';

/** One result: the compact one-line row, or the long row with every metric as a bar. */
import { m } from 'motion/react';
import Link from 'next/link';
import { useRowMotion } from '@/components/motion/row-motion';
import { Badge } from '@/components/ui/Badge';
import { PercentileBar } from '@/components/ui/PercentileBar';
import type { PlayerSearchRow } from '@/lib/api';
import { displayName, formatAge, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import { KeyMetricChip, MatchedChip, ScoreFigure } from './MetricChips';
import { compactFigure, metricFigure, profileHref, ROW_METRICS, rowMetrics } from './result-row';

export interface RowProps {
  row: PlayerSearchRow;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  sort: string;
  scored: boolean;
  /** Position on the page and rows on the page: they time the row's entrance and allow the sort slide. */
  index: number;
  total: number;
}

/** Ignore clicks on the row's own controls: they do their own thing. */
function openUnlessControl(e: React.MouseEvent, onOpen: () => void) {
  if ((e.target as HTMLElement).closest('a, input, button')) return;
  onOpen();
}

/** About 44px a row at md and up; below md the row is a slim card with the lead figure on the right. */
export function CompactRow({
  row,
  selected,
  onToggle,
  onOpen,
  sort,
  scored,
  basis,
  index,
  total,
}: RowProps & { basis: 'total' | 'per90' }) {
  const motion = useRowMotion(index, total);
  const position = positionLabel(row.position_group);
  const { sorted, rest } = rowMetrics(row, sort, ROW_METRICS + 1);
  const lead = sorted ?? rest[0] ?? null;
  const keys = (sorted ? rest : rest.slice(1)).slice(0, ROW_METRICS);
  const figure = lead ? compactFigure(lead, basis) : undefined;
  return (
    <m.tr
      {...motion}
      data-reveal=""
      role="row"
      data-testid="player-row"
      aria-selected={selected}
      className="cursor-pointer border-t border-line transition-colors duration-(--dur-1) hover:bg-slate-2 aria-selected:bg-slate-2 max-md:flex max-md:items-center max-md:gap-3 max-md:px-3 max-md:py-2"
      onClick={(e) => openUnlessControl(e, onOpen)}
    >
      <td role="cell" className="px-3 py-1 max-md:p-0">
        <input
          type="checkbox"
          aria-label={strings.home.selectRow(displayName(row))}
          checked={selected}
          onChange={onToggle}
          className="size-4 accent-magnet-blue"
        />
      </td>
      <td role="cell" className="px-3 py-1 max-md:min-w-0 max-md:flex-1 max-md:p-0">
        <Link
          href={profileHref(row)}
          className="block truncate font-semibold leading-tight text-chalk hover:underline"
        >
          {displayName(row)}
        </Link>
        <div className="truncate text-sm leading-tight text-chalk-2">
          <span>{row.team_name ?? ''}</span>
          <span className="md:hidden">
            {strings.home.compact.mobileMeta(
              position,
              formatAge(row.age),
              Math.round(row.minutes),
              row.team_name !== null,
            )}
          </span>
        </div>
      </td>
      <td role="cell" className="px-3 py-1 max-md:hidden">
        <div className="flex flex-col items-start leading-tight">
          <Badge className="whitespace-nowrap">{position}</Badge>
          {row.role_label && (
            <span
              className="max-w-full truncate text-sm text-chalk-2"
              title={strings.home.roleTitle}
            >
              {row.role_label}
            </span>
          )}
        </div>
      </td>
      <td role="cell" className="px-3 py-1 tabular-nums max-md:hidden">
        {formatAge(row.age)}
      </td>
      <td role="cell" className="px-3 py-1 tabular-nums max-md:hidden">
        {Math.round(row.minutes)}
      </td>
      <td role="cell" className="px-3 py-1 max-md:shrink-0 max-md:p-0">
        {scored && (
          <>
            <PercentileBar
              animate
              compact
              label={strings.home.score.column}
              percentile={row.score}
              sortedBy={sort === 'score'}
              className="max-md:hidden"
            />
            <span aria-hidden="true" className="num block text-end text-sm leading-tight md:hidden">
              <span className="block text-base text-chalk">
                {row.score === null ? strings.home.noPercentile : Math.round(row.score)}
              </span>
              <span className="text-chalk-2">{strings.home.score.column}</span>
            </span>
          </>
        )}
        {!scored && lead && (
          <>
            <PercentileBar
              animate
              compact
              label={lead.label}
              percentile={lead.percentile}
              display={figure}
              sortedBy={!!sorted}
              className="max-md:hidden"
            />
            <span
              aria-hidden="true"
              className="num block text-end text-sm leading-tight whitespace-nowrap md:hidden"
            >
              <span className="block text-base text-chalk">
                {lead.percentile === null ? strings.home.noPercentile : Math.round(lead.percentile)}
              </span>
              <span className="text-chalk-2">{figure}</span>
            </span>
          </>
        )}
      </td>
      <td role="cell" className="px-3 py-1 max-md:hidden">
        <div className="flex items-center gap-1.5">
          {scored
            ? row.matched.map((m) => <MatchedChip key={m.metric_id} matched={m} />)
            : keys.map((m) => <KeyMetricChip key={m.metric_id} metric={m} />)}
        </div>
      </td>
    </m.tr>
  );
}

/** The long row: every metric as a labelled bar, the sorted one flagged. Page size 20. */
export function DetailedRow({
  row,
  selected,
  onToggle,
  onOpen,
  sort,
  scored,
  index,
  total,
}: RowProps) {
  const motion = useRowMotion(index, total);
  const position = positionLabel(row.position_group);
  const { sorted, rest } = rowMetrics(row, sort);
  return (
    <m.tr
      {...motion}
      data-reveal=""
      role="row"
      data-testid="player-row"
      aria-selected={selected}
      className="cursor-pointer border-t border-line transition-colors duration-(--dur-1) hover:bg-slate-2 aria-selected:bg-slate-2 max-md:flex max-md:flex-wrap max-md:items-start max-md:px-3 max-md:py-3"
      onClick={(e) => openUnlessControl(e, onOpen)}
    >
      <td role="cell" className="px-3 py-2 max-md:p-0 max-md:pr-3 max-md:pt-1">
        <input
          type="checkbox"
          aria-label={strings.home.selectRow(displayName(row))}
          checked={selected}
          onChange={onToggle}
          className="size-4 accent-magnet-blue"
        />
      </td>
      <td role="cell" className="px-3 py-2 max-md:min-w-0 max-md:flex-1 max-md:p-0">
        <Link href={profileHref(row)} className="font-semibold text-chalk hover:underline">
          {displayName(row)}
        </Link>
        <div className="text-sm text-chalk-2">{row.team_name ?? ''}</div>
        <p className="mt-1 text-sm text-chalk-2 md:hidden">
          {strings.home.rowMeta(position, formatAge(row.age), Math.round(row.minutes), row.matches)}
        </p>
      </td>
      <td role="cell" className="px-3 py-2 max-md:hidden">
        <Badge>{position}</Badge>
        {row.role_label && (
          <span className="mt-1 block text-sm text-chalk-2" title={strings.home.roleTitle}>
            {row.role_label}
          </span>
        )}
      </td>
      <td role="cell" className="px-3 py-2 tabular-nums max-md:hidden">
        {formatAge(row.age)}
      </td>
      <td role="cell" className="px-3 py-2 tabular-nums max-md:hidden">
        {Math.round(row.minutes)}
      </td>
      <td role="cell" className="px-3 py-2 tabular-nums max-md:hidden">
        {row.matches}
      </td>
      {scored && (
        <td role="cell" className="px-3 py-2 max-md:mt-3 max-md:w-full max-md:p-0">
          <span className="md:hidden">{strings.home.score.column}: </span>
          <ScoreFigure row={row} />
        </td>
      )}
      <td
        role="cell"
        className="min-w-72 space-y-1 px-3 py-2 max-md:mt-3 max-md:w-full max-md:min-w-0 max-md:p-0"
      >
        {scored &&
          row.matched.map((m) => (
            <PercentileBar
              animate
              key={`matched-${m.metric_id}`}
              label={m.label}
              percentile={m.percentile}
              term={m.metric_id}
            />
          ))}
        {!scored && sorted && (
          <PercentileBar
            animate
            key={`sort-${sorted.metric_id}`}
            label={sorted.label}
            percentile={sorted.percentile}
            display={metricFigure(sorted)}
            term={sorted.metric_id}
            sortedBy
          />
        )}
        {(scored ? [] : rest).map((m) => (
          <PercentileBar
            animate
            key={m.metric_id}
            label={m.label}
            percentile={m.percentile}
            display={metricFigure(m)}
          />
        ))}
      </td>
    </m.tr>
  );
}
