'use client';

/** The column headings of the results table, with the sort buttons. */
import { cn } from '@/components/ui/cn';
import { Term } from '@/components/ui/Term';
import { strings } from '@/lib/strings';

export type SortColumn = 'name' | 'age' | 'minutes' | 'matches' | 'score';
export type AriaSort = 'ascending' | 'descending' | 'none';

export function DetailedHead({
  ariaSort,
  onSort: sortBy,
  scored,
}: {
  ariaSort: (column: SortColumn) => AriaSort;
  onSort: (column: SortColumn) => void;
  scored: boolean;
}) {
  return (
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
  );
}

export function CompactHead({
  ariaSort,
  onSort,
  leadLabel,
  leadSorted,
  leadDir,
  scored,
  onSortLead,
}: {
  ariaSort: (column: SortColumn) => AriaSort;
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

function SortHeader({
  label,
  sort,
  onSort,
  className,
}: {
  label: string;
  sort: AriaSort;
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
