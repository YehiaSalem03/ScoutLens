'use client';

/** The table of a page of results, or its skeleton while there is no page yet. */
import { useRouter } from 'next/navigation';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PlayerSearchPage, PlayerSearchRow } from '@/lib/api';
import { parsePairs, type HomeParams } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { leadOf, profileHref, rowKey } from './result-row';
import { CompactRow, DetailedRow } from './ResultRows';
import { CompactHead, DetailedHead, type AriaSort, type SortColumn } from './ResultsHead';

const SKELETON_ROWS = 6;

export function PlayerTable({
  page,
  params,
  currentSort,
  fetching,
  stale,
  selected,
  onToggle,
  ariaSort,
  onSort: sortBy,
  onSortLead,
}: {
  page: PlayerSearchPage | undefined;
  params: HomeParams;
  currentSort: string;
  fetching: boolean;
  /** The rows of the previous search are still on screen. */
  stale: boolean;
  selected: ReadonlyMap<string, PlayerSearchRow>;
  onToggle: (row: PlayerSearchRow) => void;
  ariaSort: (column: SortColumn) => AriaSort;
  onSort: (column: SortColumn) => void;
  /** Flips the direction of the metric the list is sorted by. */
  onSortLead: () => void;
}) {
  const router = useRouter();
  const compact = params.view === 'compact';
  // A scored search (weights and a position) adds the Score column and shows the matched metrics.
  const scored = !!params.pos && parsePairs(params.weights).length > 0;
  // The lead column shows the metric the list is sorted by; a column sort falls back to the first key metric.
  const leadMetric = page?.items[0] ? leadOf(page.items[0], currentSort) : null;
  const leadSorted =
    (!!leadMetric && leadMetric.metric_id === page?.items[0]?.sort_metric?.metric_id) ||
    (!!leadMetric && leadMetric.metric_id === currentSort);
  const leadLabel = leadSorted && leadMetric ? leadMetric.label : strings.home.compact.leadMetric;

  return (
    <div
      className={cn(
        'rounded-board bg-slate',
        compact ? 'md:overflow-x-clip' : 'md:overflow-x-auto',
      )}
      aria-busy={fetching}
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
            onSortLead={onSortLead}
          />
        ) : (
          <DetailedHead ariaSort={ariaSort} onSort={sortBy} scored={scored} />
        )}
        <tbody
          role="rowgroup"
          className={cn(compact && 'max-md:block', stale && 'opacity-60 transition-opacity')}
        >
          {!page &&
            Array.from({ length: SKELETON_ROWS }, (_, i) => (
              <tr key={i} role="row" className="border-t border-line" aria-hidden="true">
                <td role="cell" colSpan={compact ? 6 : 7 + (scored ? 1 : 0)} className="px-3 py-3">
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
              onToggle: () => onToggle(row),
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
  );
}
