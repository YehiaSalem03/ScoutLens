'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchPlayerSearch, type PlayerSearchPage, type PlayerSearchRow } from '@/lib/api';
import { displayName, formatAge, positionLabel } from '@/lib/format';
import { resolveSort, searchKey, toSearchParams } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PercentileBar, PercentileLegend } from '@/components/ui/PercentileBar';
import { TermHint } from '@/components/ui/TermHint';
import { addEntry, shortlistStore } from '@/lib/storage/shortlist-store';
import { FilterBar } from './FilterBar';

/** Key metrics shown per row: the full set is on the profile; the table needs a glance. */
const ROW_METRICS = 3;
const SKELETON_ROWS = 6;

const MAX_COMPARE = 3;

type SortColumn = 'name' | 'age' | 'minutes' | 'matches';

const rowKey = (row: PlayerSearchRow) => `${row.player_id}|${row.comp_season}`;

/** The compare link for the selected rows; `comp` is only pinned when they all share one. */
function compareHref(rows: readonly PlayerSearchRow[]): string {
  const ids = [...new Set(rows.map((r) => r.player_id))];
  const comps = new Set(rows.map((r) => r.comp_season));
  const comp = comps.size === 1 ? `&comp=${encodeURIComponent([...comps][0] ?? '')}` : '';
  return `/compare?ids=${ids.join(',')}${comp}`;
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

  function addSelected() {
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
    if (added > 0) toast.success(strings.home.addedMany(added));
    else toast.info(strings.home.alreadyListed);
    setSelected(new Map());
  }

  const currentSort = resolveSort(params);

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
      <FilterBar ageUnknownExcluded={page?.age_unknown_excluded ?? null} />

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
            <p className="text-sm text-ink-muted" aria-live="polite">
              {page ? strings.home.resultCount(page.total) : strings.home.loading}
            </p>
            <PercentileLegend />
          </div>
          {chosen.length > 0 && (
            <div
              role="region"
              aria-label={strings.home.selectedCount(chosen.length)}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-brand-500/40 bg-brand-500/10 px-3 py-2"
            >
              <p className="mr-auto text-sm font-medium text-ink">
                {strings.home.selectedCount(chosen.length)}
              </p>
              {canCompare ? (
                <Link href={compareHref(chosen)} className={buttonClass('primary', 'sm')}>
                  {strings.home.compareSelected}
                </Link>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled
                  title={
                    distinctPlayers > MAX_COMPARE
                      ? strings.home.compareMax
                      : strings.home.compareNeed
                  }
                >
                  {strings.home.compareSelected}
                </Button>
              )}
              <Button size="sm" onClick={addSelected}>
                {strings.home.addSelected}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Map())}>
                {strings.home.clearSelection}
              </Button>
            </div>
          )}
          <div
            className="overflow-x-auto rounded-lg border border-line bg-surface"
            aria-busy={query.isFetching}
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-raised text-xs text-ink-muted">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2">
                    <span className="sr-only">{strings.home.selectColumn}</span>
                  </th>
                  <SortHeader
                    label={strings.home.columns.player}
                    sort={ariaSort('name')}
                    onSort={() => sortBy('name')}
                  />
                  <th scope="col" className="px-3 py-2 font-medium">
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
                  <th scope="col" className="px-3 py-2 font-medium">
                    <TermHint term="percentile">{strings.home.columns.keyMetrics}</TermHint>
                  </th>
                </tr>
              </thead>
              <tbody className={query.isPlaceholderData ? 'opacity-60' : undefined}>
                {!page &&
                  Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <tr key={i} className="border-t border-line" aria-hidden="true">
                      <td colSpan={7} className="px-3 py-3">
                        <div className="h-4 animate-pulse rounded bg-surface-raised" />
                      </td>
                    </tr>
                  ))}
                {page?.items.map((row) => (
                  <tr
                    key={`${row.player_id}-${row.comp_season}`}
                    data-testid="player-row"
                    aria-selected={selected.has(rowKey(row))}
                    className="cursor-pointer border-t border-line hover:bg-surface-raised aria-selected:bg-brand-500/10"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('a, input, button')) return;
                      router.push(profileHref(row));
                    }}
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={strings.home.selectRow(displayName(row))}
                        checked={selected.has(rowKey(row))}
                        onChange={() => toggle(row)}
                        className="size-4 accent-brand-500"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={profileHref(row)}
                        className="font-medium text-brand-500 hover:underline"
                      >
                        {displayName(row)}
                      </Link>
                      <div className="text-xs text-ink-muted">{row.team_name ?? ''}</div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge>{positionLabel(row.position_group)}</Badge>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{formatAge(row.age)}</td>
                    <td className="px-3 py-2 tabular-nums">{Math.round(row.minutes)}</td>
                    <td className="px-3 py-2 tabular-nums">{row.matches}</td>
                    <td className="min-w-64 space-y-1 px-3 py-2">
                      {row.key_metrics.slice(0, ROW_METRICS).map((m) => (
                        <PercentileBar
                          key={m.metric_id}
                          label={m.label}
                          percentile={m.percentile}
                        />
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {page && page.items.length === 0 && (
            <EmptyState title={strings.home.emptyTitle}>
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

function SortHeader({
  label,
  sort,
  onSort,
}: {
  label: string;
  sort: 'ascending' | 'descending' | 'none';
  onSort: () => void;
}) {
  return (
    <th scope="col" aria-sort={sort} className="px-3 py-2 font-medium">
      <button
        type="button"
        onClick={onSort}
        className="inline-flex items-center gap-1 hover:text-ink"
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
    <nav aria-label="Pagination" className="flex items-center justify-end gap-3 text-sm">
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {strings.home.previous}
      </Button>
      <span className="text-ink-muted">{strings.home.page(page, pages)}</span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {strings.home.next}
      </Button>
    </nav>
  );
}
