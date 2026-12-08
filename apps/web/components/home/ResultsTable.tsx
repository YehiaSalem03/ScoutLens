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
import { PercentileBar } from '../cards/visuals';
import { EmptyState } from '../ui/EmptyState';
import { FilterBar } from './FilterBar';

/** Key metrics shown per row: the full set is on the profile; the table needs a glance. */
const ROW_METRICS = 3;
const SKELETON_ROWS = 6;

type SortColumn = 'name' | 'age' | 'minutes' | 'matches';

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
        <div role="alert" className="rounded-lg border border-negative/50 p-4">
          <p className="font-medium text-negative">{strings.home.errorTitle}</p>
          <p className="mt-1 text-sm text-ink-muted">{strings.home.errorBody}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised"
          >
            {strings.home.retry}
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {page ? strings.home.resultCount(page.total) : strings.home.loading}
          </p>
          <div
            className="overflow-x-auto rounded-lg border border-line"
            aria-busy={query.isFetching}
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-xs text-ink-muted">
                <tr>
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
                    {strings.home.columns.keyMetrics}
                  </th>
                </tr>
              </thead>
              <tbody className={query.isPlaceholderData ? 'opacity-60' : undefined}>
                {!page &&
                  Array.from({ length: SKELETON_ROWS }, (_, i) => (
                    <tr key={i} className="border-t border-line" aria-hidden="true">
                      <td colSpan={6} className="px-3 py-3">
                        <div className="h-4 animate-pulse rounded bg-surface-raised" />
                      </td>
                    </tr>
                  ))}
                {page?.items.map((row) => (
                  <tr
                    key={`${row.player_id}-${row.comp_season}`}
                    data-testid="player-row"
                    className="cursor-pointer border-t border-line hover:bg-surface-raised"
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest('a')) return;
                      router.push(profileHref(row));
                    }}
                  >
                    <td className="px-3 py-2">
                      <Link
                        href={profileHref(row)}
                        className="font-medium text-brand-500 hover:underline"
                      >
                        {displayName(row)}
                      </Link>
                      <div className="text-xs text-ink-muted">{row.team_name ?? ''}</div>
                    </td>
                    <td className="px-3 py-2">{positionLabel(row.position_group)}</td>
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
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="rounded-md border border-line px-3 py-1 enabled:hover:bg-surface-raised disabled:opacity-40"
      >
        {strings.home.previous}
      </button>
      <span className="text-ink-muted">{strings.home.page(page, pages)}</span>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className="rounded-md border border-line px-3 py-1 enabled:hover:bg-surface-raised disabled:opacity-40"
      >
        {strings.home.next}
      </button>
    </nav>
  );
}
