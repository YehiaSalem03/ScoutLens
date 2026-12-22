'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { m } from 'motion/react';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchPlayerSearch, type PlayerSearchPage, type PlayerSearchRow } from '@/lib/api';
import { displayName, formatAge, formatPer90, positionLabel } from '@/lib/format';
import {
  parsePairs,
  resolveSort,
  searchKey,
  toSearchParams,
  type HomeView,
} from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';
import { toast } from 'sonner';
import { flyToShortlist } from '@/components/motion/fly-to-shortlist';
import { Fill } from '@/components/motion/Fill';
import { useRowMotion } from '@/components/motion/row-motion';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PercentileBar, PercentileLegend } from '@/components/ui/PercentileBar';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/components/ui/cn';
import { Tooltip } from '@/components/ui/Tooltip';
import { Term } from '@/components/ui/Term';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { CriteriaChips } from './CriteriaChips';
import { FilterBar } from './FilterBar';
import { ProfileStrip } from './ProfileStrip';

/** Key metrics shown per row: the full set is on the profile; the table needs a glance. */
const ROW_METRICS = 3;
const SKELETON_ROWS = 6;

const MAX_COMPARE = 3;

type SortColumn = 'name' | 'age' | 'minutes' | 'matches' | 'score';

/** Leaving the position behind also drops the criteria that belong to it: percentiles are per position. */
const ANY_POSITION = { pos: null, weights: null, min: null, profile: null } as const;

const rowKey = (row: PlayerSearchRow) => `${row.player_id}|${row.comp_season}`;

/** The compare link for the selected rows; `comp` is only pinned when they all share one. */
function compareHref(rows: readonly PlayerSearchRow[]): string {
  const ids = [...new Set(rows.map((r) => r.player_id))];
  const comps = new Set(rows.map((r) => r.comp_season));
  const comp = comps.size === 1 ? `&comp=${encodeURIComponent([...comps][0] ?? '')}` : '';
  return `/compare?ids=${ids.join(',')}${comp}`;
}

type RowMetric = PlayerSearchRow['key_metrics'][number];

/** A season total: whole counts as integers, model totals (xG, xA, xT) to one decimal. */
function formatTotal(total: number): string {
  return Number.isInteger(total) ? String(total) : total.toFixed(1);
}

/**
 * The metric's own figures, shown with its percentile: the season total first, then the rate
 * ("11 total · 0.55 per 90"), or "78.0%" for a rate metric.
 */
function metricFigure(m: RowMetric): string | undefined {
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

function profileHref(row: PlayerSearchRow): string {
  return `/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`;
}

/**
 * Client results table. Page 1 of the initial URL arrives from the server (`initialPage`, fast
 * first paint and shareable URL); every later sort, filter or page change refetches here and
 * keeps the previous rows on screen while it does.
 */
export function ResultsTable({
  dataVersion,
  initialPage,
}: {
  dataVersion: string;
  initialPage: PlayerSearchPage | null;
}) {
  const router = useRouter();
  const [params, setParams] = useHomeParams();
  const request = toSearchParams(params);
  const key = searchKey(request);
  // The server rendered the URL we hydrated with, so its page belongs to that key only: handing it
  // to later keys as initialData would show page 1 of the old filters under the new ones.
  const [initialKey] = useState(key);

  const query = useQuery({
    queryKey: ['players-search', dataVersion, key],
    queryFn: () => fetchPlayerSearch(request),
    initialData: key === initialKey ? (initialPage ?? undefined) : undefined,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });

  const page = query.data;

  // Selection survives paging and re-sorting: a scout builds a short list across several pages.
  const [selected, setSelected] = useState<ReadonlyMap<string, PlayerSearchRow>>(new Map());
  function toggle(row: PlayerSearchRow) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (!next.delete(rowKey(row))) next.set(rowKey(row), row);
      return next;
    });
  }
  const chosen = [...selected.values()];
  const distinctPlayers = new Set(chosen.map((r) => r.player_id)).size;
  const canCompare = distinctPlayers >= 2 && distinctPlayers <= MAX_COMPARE;

  function addSelected(from: DOMRect) {
    const before = shortlistStore.getSnapshot().data.entries.length;
    shortlistStore.update((d) =>
      chosen.reduce(
        (acc, r) =>
          addEntry(acc, {
            player_id: r.player_id,
            comp_season: r.comp_season,
            name: displayName(r),
            team_name: r.team_name,
            position_group: r.position_group,
            minutes: r.minutes,
          }),
        d,
      ),
    );
    const added = shortlistStore.getSnapshot().data.entries.length - before;
    if (added > 0) {
      flyToShortlist(from);
      toast.success(strings.home.addedMany(added));
    } else toast.info(strings.home.alreadyListed);
    // The selection bar closes with its button, so leave focus on the first row that was picked.
    document
      .querySelector<HTMLInputElement>('[data-testid="player-row"] input:checked')
      ?.focus({ preventScroll: true });
    setSelected(new Map());
  }

  const currentSort = resolveSort(params);
  const compact = params.view === 'compact';
  // A scored search (weights and a position) adds the Score column and shows the matched metrics.
  const scored = !!params.pos && parsePairs(params.weights).length > 0;
  // The lead column shows the metric the list is sorted by; a column sort falls back to the first key metric.
  const leadMetric = page?.items[0] ? leadOf(page.items[0], currentSort) : null;
  const leadSorted =
    (!!leadMetric && leadMetric.metric_id === page?.items[0]?.sort_metric?.metric_id) ||
    (!!leadMetric && leadMetric.metric_id === currentSort);
  const leadLabel = leadSorted && leadMetric ? leadMetric.label : strings.home.compact.leadMetric;

  function sortBy(column: SortColumn) {
    const isCurrent = currentSort === column;
    void setParams({
      sort: column,
      dir: isCurrent
        ? params.dir === 'desc'
          ? 'asc'
          : 'desc'
        : column === 'name'
          ? 'asc'
          : 'desc',
      page: null,
    });
  }

  const ariaSort = (column: SortColumn) =>
    currentSort === column ? (params.dir === 'asc' ? 'ascending' : 'descending') : 'none';

  return (
    <div className="space-y-4">
      <ProfileStrip />
      <FilterBar ageUnknownExcluded={page?.age_unknown_excluded ?? null} />
      <CriteriaChips excluded={page?.excluded_low_minutes ?? 0} />

      {query.isError && !page ? (
        <ErrorState
          title={strings.home.errorTitle}
          onRetry={() => void query.refetch()}
          retryLabel={strings.home.retry}
        >
          {strings.home.errorBody}
        </ErrorState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base text-chalk-2" aria-live="polite">
              {query.isFetching || !page
                ? strings.home.updating
                : strings.home.resultCount(page.total)}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <PercentileLegend />
              <ViewToggle
                view={params.view}
                onView={(view) => void setParams({ view, page: null })}
              />
            </div>
          </div>
          <div className="h-0.5">
            {query.isFetching && <ProgressBar label={strings.home.updating} />}
          </div>
          {chosen.length > 0 && (
            <div
              role="region"
              aria-label={strings.home.selectedCount(chosen.length)}
              className="flex flex-wrap items-center gap-2 rounded-board border border-line-strong bg-slate-2 px-4 py-3"
            >
              <p className="mr-auto text-base font-semibold text-chalk">
                {strings.home.selectedCount(chosen.length)}
              </p>
              {canCompare ? (
                <Link href={compareHref(chosen)} className={buttonClass('primary', 'sm')}>
                  {strings.home.compareSelected}
                </Link>
              ) : (
                <>
                  {/* Visible text, not a title: touch and keyboard users never see a tooltip on a disabled button. */}
                  <span id="compare-hint" className="text-sm text-chalk-2">
                    {distinctPlayers > MAX_COMPARE
                      ? strings.home.compareMax
                      : strings.home.compareNeed}
                  </span>
                  <Button size="sm" variant="primary" disabled aria-describedby="compare-hint">
                    {strings.home.compareSelected}
                  </Button>
                </>
              )}
              <Button
                size="sm"
                onClick={(e) => addSelected(e.currentTarget.getBoundingClientRect())}
              >
                {strings.home.addSelected}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Map())}>
                {strings.home.clearSelection}
              </Button>
            </div>
          )}
          <div
            className={cn(
              'rounded-board bg-slate',
              compact ? 'md:overflow-x-clip' : 'md:overflow-x-auto',
            )}
            aria-busy={query.isFetching}
          >
            {/* Explicit roles keep the table semantics when the rows turn into stacked cards below md. */}
            <table
              role="table"
              className={cn('w-full text-left text-base', compact && 'max-md:block md:table-fixed')}
            >
              {compact ? (
                <CompactHead
                  ariaSort={ariaSort}
                  onSort={sortBy}
                  leadLabel={leadLabel}
                  leadSorted={leadSorted}
                  leadDir={params.dir}
                  scored={scored}
                  onSortLead={() =>
                    void setParams({ dir: params.dir === 'desc' ? 'asc' : 'desc', page: null })
                  }
                />
              ) : (
                <thead role="rowgroup" className="max-md:hidden text-sm text-chalk-2">
                  <tr role="row" className="border-b-2 border-line">
                    <th role="columnheader" scope="col" className="w-10 px-3 py-2">
                      <span className="sr-only">{strings.home.selectColumn}</span>
                    </th>
                    <SortHeader
                      label={strings.home.columns.player}
                      sort={ariaSort('name')}
                      onSort={() => sortBy('name')}
                    />
                    <th role="columnheader" scope="col" className="px-3 py-2 font-medium">
                      {strings.home.columns.position}
                    </th>
                    <SortHeader
                      label={strings.home.columns.age}
                      sort={ariaSort('age')}
                      onSort={() => sortBy('age')}
                    />
                    <SortHeader
                      label={strings.home.columns.minutes}
                      sort={ariaSort('minutes')}
                      onSort={() => sortBy('minutes')}
                    />
                    <SortHeader
                      label={strings.home.columns.matches}
                      sort={ariaSort('matches')}
                      onSort={() => sortBy('matches')}
                    />
                    {scored && (
                      <SortHeader
                        label={strings.home.score.column}
                        sort={ariaSort('score')}
                        onSort={() => sortBy('score')}
                      />
                    )}
                    <th role="columnheader" scope="col" className="px-3 py-2 font-medium">
                      <Term id="percentile">{strings.home.columns.keyMetrics}</Term>
                    </th>
                  </tr>
                </thead>
              )}
              <tbody
                role="rowgroup"
                className={cn(
                  compact && 'max-md:block',
                  query.isPlaceholderData && 'opacity-60 transition-opacity',
                )}
              >
                {!page &&
                  Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <tr key={i} role="row" className="border-t border-line" aria-hidden="true">
                      <td
                        role="cell"
                        colSpan={compact ? 6 : 7 + (scored ? 1 : 0)}
                        className="px-3 py-3"
                      >
                        <Skeleton className="h-5" />
                      </td>
                    </tr>
                  ))}
                {page?.items.map((row, index) => {
                  const common = {
                    index,
                    total: page.items.length,
                    row,
                    selected: selected.has(rowKey(row)),
                    onToggle: () => toggle(row),
                    onOpen: () => router.push(profileHref(row)),
                    sort: currentSort,
                    scored,
                  };
                  return compact ? (
                    <CompactRow
                      key={`${row.player_id}-${row.comp_season}`}
                      {...common}
                      basis={params.basis}
                    />
                  ) : (
                    <DetailedRow key={`${row.player_id}-${row.comp_season}`} {...common} />
                  );
                })}
              </tbody>
            </table>
          </div>

          {page && page.items.length === 0 && (
            <EmptyState
              title={strings.home.emptyTitle}
              action={
                <>
                  <Button
                    size="sm"
                    onClick={() =>
                      void setParams({
                        q: null,
                        pos: null,
                        weights: null,
                        min: null,
                        role: null,
                        profile: null,
                        ageMin: null,
                        ageMax: null,
                        minMinutes: null,
                        page: null,
                      })
                    }
                  >
                    {strings.home.clearFilters}
                  </Button>
                  {params.pos && (
                    <Button
                      size="sm"
                      onClick={() => void setParams({ ...ANY_POSITION, page: null })}
                    >
                      {strings.home.searchAllPositions}
                    </Button>
                  )}
                </>
              }
            >
              {strings.home.empty({
                position: params.pos
                  ? strings.positions[params.pos].toLowerCase() + 's'
                  : undefined,
                minMinutes: params.minMinutes,
                query: params.q.trim() || undefined,
              })}{' '}
              {strings.home.emptyHint}
            </EmptyState>
          )}

          {page && page.total > page.page_size && (
            <Pager
              page={page.page}
              pages={Math.ceil(page.total / page.page_size)}
              onPage={(p) => void setParams({ page: p })}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The metric a compact row leads with: the sorted one, else the position's first key metric. */
function leadOf(row: PlayerSearchRow, sort: string): RowMetric | null {
  const { sorted, rest } = rowMetrics(row, sort, ROW_METRICS + 1);
  return sorted ?? rest[0] ?? null;
}

interface RowProps {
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

/** A compact figure on the chosen basis: the season total or the rate, on one line. */
function compactFigure(m: RowMetric, basis: 'total' | 'per90'): string | undefined {
  if (m.unit === '%') {
    const value = m.per90 ?? m.total;
    return value === null ? undefined : formatPer90(value, '%');
  }
  if (basis === 'total' && m.total !== null)
    return strings.home.compact.total(formatTotal(m.total));
  if (m.per90 !== null) return formatPer90(m.per90, m.unit);
  return m.total === null ? undefined : strings.home.compact.total(formatTotal(m.total));
}

/** About 44px a row at md and up; below md the row is a slim card with the lead figure on the right. */
function CompactRow({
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

type Matched = PlayerSearchRow['matched'][number];

/** The weighted score of a scored search, with the matched metrics on hover and keyboard focus. */
function ScoreFigure({ row }: { row: PlayerSearchRow }) {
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
function MatchedChip({ matched }: { matched: Matched }) {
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
function KeyMetricChip({ metric }: { metric: RowMetric }) {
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

/** The long row: every metric as a labelled bar, the sorted one flagged. Page size 20. */
function DetailedRow({ row, selected, onToggle, onOpen, sort, scored, index, total }: RowProps) {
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

function CompactHead({
  ariaSort,
  onSort,
  leadLabel,
  leadSorted,
  leadDir,
  scored,
  onSortLead,
}: {
  ariaSort: (column: SortColumn) => 'ascending' | 'descending' | 'none';
  onSort: (column: SortColumn) => void;
  leadLabel: string;
  leadSorted: boolean;
  leadDir: 'asc' | 'desc';
  scored: boolean;
  onSortLead: () => void;
}) {
  const H = strings.home;
  return (
    <thead
      role="rowgroup"
      className="sticky top-14 z-10 bg-slate text-sm text-chalk-2 shadow-[0_2px_0_0_var(--line)] max-md:hidden"
    >
      <tr role="row">
        <th role="columnheader" scope="col" className="w-10 px-3 py-2">
          <span className="sr-only">{H.selectColumn}</span>
        </th>
        <SortHeader
          label={H.columns.player}
          sort={ariaSort('name')}
          onSort={() => onSort('name')}
          className="w-[20%]"
        />
        <th role="columnheader" scope="col" className="w-44 px-3 py-2 font-medium">
          {H.columns.position}
        </th>
        <SortHeader
          label={H.columns.age}
          sort={ariaSort('age')}
          onSort={() => onSort('age')}
          className="w-16"
        />
        <SortHeader
          label={H.compact.minutes}
          sort={ariaSort('minutes')}
          onSort={() => onSort('minutes')}
          className="w-24"
        />
        {scored ? (
          <SortHeader
            label={H.score.column}
            sort={ariaSort('score')}
            onSort={() => onSort('score')}
            className="w-[30%]"
          />
        ) : leadSorted ? (
          <SortHeader
            label={leadLabel}
            sort={leadDir === 'asc' ? 'ascending' : 'descending'}
            onSort={onSortLead}
            className="w-[30%]"
          />
        ) : (
          <th role="columnheader" scope="col" className="w-[30%] px-3 py-2 font-medium">
            {leadLabel}
          </th>
        )}
        <th role="columnheader" scope="col" className="px-3 py-2 font-medium">
          <Term id="percentile">{H.compact.keyMetrics}</Term>
        </th>
      </tr>
    </thead>
  );
}

function ViewToggle({ view, onView }: { view: HomeView; onView: (view: HomeView) => void }) {
  return (
    <div role="group" aria-label={strings.home.compact.viewLabel} className="flex gap-1">
      {(['compact', 'detailed'] as const).map((v) => (
        <Button
          key={v}
          size="sm"
          variant={view === v ? 'primary' : 'secondary'}
          aria-pressed={view === v}
          onClick={() => onView(v)}
        >
          {v === 'compact' ? strings.home.compact.viewCompact : strings.home.compact.viewDetailed}
        </Button>
      ))}
    </div>
  );
}

function SortHeader({
  label,
  sort,
  onSort,
  className,
}: {
  label: string;
  sort: 'ascending' | 'descending' | 'none';
  onSort: () => void;
  className?: string;
}) {
  return (
    <th
      role="columnheader"
      scope="col"
      aria-sort={sort}
      className={cn('px-3 py-2 font-medium', className)}
    >
      <button
        type="button"
        onClick={onSort}
        className="inline-flex items-center gap-1 hover:text-chalk"
      >
        {label}
        <span aria-hidden="true">
          {sort === 'ascending' ? '▲' : sort === 'descending' ? '▼' : ''}
        </span>
      </button>
    </th>
  );
}

function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-3 text-base">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {strings.home.previous}
      </Button>
      <span className="text-chalk-2">{strings.home.page(page, pages)}</span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {strings.home.next}
      </Button>
    </nav>
  );
}
