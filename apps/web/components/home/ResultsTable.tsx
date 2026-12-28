'use client';

import { ErrorState } from '@/components/ui/ErrorState';
import { PercentileLegend } from '@/components/ui/PercentileBar';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { PlayerSearchPage } from '@/lib/api';
import { strings } from '@/lib/strings';
import { CriteriaChips } from './CriteriaChips';
import { FilterBar } from './FilterBar';
import { PlayerTable } from './PlayerTable';
import { ProfileStrip } from './ProfileStrip';
import { NoResults, Pager, ViewToggle } from './ResultsControls';
import { SelectionBar } from './SelectionBar';
import { useResultsSearch } from './useResultsSearch';
import { useRowSelection } from './useRowSelection';

/** Leaving the position behind also drops the criteria that belong to it: percentiles are per position. */
const ANY_POSITION = { pos: null, weights: null, min: null, profile: null } as const;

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
  const { params, setParams, query, currentSort, sortBy, ariaSort } = useResultsSearch(
    dataVersion,
    initialPage,
  );
  const page = query.data;
  const selection = useRowSelection();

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
          {selection.chosen.length > 0 && (
            <SelectionBar
              chosen={selection.chosen}
              distinctPlayers={selection.distinctPlayers}
              canCompare={selection.canCompare}
              onAdd={selection.addSelected}
              onClear={selection.clear}
            />
          )}
          <PlayerTable
            page={page}
            params={params}
            currentSort={currentSort}
            fetching={query.isFetching}
            stale={query.isPlaceholderData}
            selected={selection.selected}
            onToggle={selection.toggle}
            ariaSort={ariaSort}
            onSort={sortBy}
            onSortLead={() =>
              void setParams({ dir: params.dir === 'desc' ? 'asc' : 'desc', page: null })
            }
          />

          {page && page.items.length === 0 && (
            <NoResults
              params={params}
              onClear={() =>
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
              onAllPositions={() => void setParams({ ...ANY_POSITION, page: null })}
            />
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
