'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { useScrollRegion } from '@/lib/use-scroll-region';
import { cn } from './cn';
import { Term, TermLabel } from './Term';

export interface Column<T> {
  key: string;
  header: string;
  /** Glossary key: the header gets an (i). Absent = the header's own name is looked up. */
  term?: string;
  cell: (row: T) => ReactNode;
  /** Present = the column is sortable by this value (null sorts last). */
  sortValue?: (row: T) => number | string | null;
  align?: 'left' | 'right';
  /** The column that carries the row link (default: the first). */
  primary?: boolean;
  className?: string;
}

type Dir = 'asc' | 'desc';

/**
 * A sortable table: sticky header, tabular numbers, and keyboard-reachable rows. With `rowHref`
 * the first column's content becomes a real link (so Tab and Enter work and middle-click opens
 * a tab) and the whole row is clickable for pointers. Sorting is local, for small tables; the
 * big player list sorts on the server and keeps its own header.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  rowHref,
  defaultSort,
  maxHeightClass,
  className,
  testId,
  rowTestId,
  rowAttrs,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string | number;
  caption: string;
  rowHref?: (row: T) => string;
  defaultSort?: { key: string; dir: Dir };
  /** e.g. "max-h-96": scrolls the body under a sticky header. */
  maxHeightClass?: string;
  className?: string;
  testId?: string;
  rowTestId?: string;
  /** Extra attributes per row (e.g. a data flag a test or style hooks onto). */
  rowAttrs?: (row: T) => Record<string, string | true | undefined>;
}) {
  const [sort, setSort] = useState<{ key: string; dir: Dir } | null>(defaultSort ?? null);
  const sorted = useMemo(() => {
    const col = sort ? columns.find((c) => c.key === sort.key) : undefined;
    if (!sort || !col?.sortValue) return rows;
    const get = col.sortValue;
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sign;
    });
  }, [rows, columns, sort]);

  const scrollRegion = useScrollRegion(caption);

  const toggle = (key: string) =>
    setSort((cur) =>
      cur?.key === key ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' },
    );

  return (
    <div {...scrollRegion} className={cn('overflow-auto', maxHeightClass, className)}>
      <table data-testid={testId} className="w-full text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-slate text-sm text-chalk-2">
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const label = c.term ? (
                <Term id={c.term}>{c.header}</Term>
              ) : (
                <TermLabel label={c.header} />
              );
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={
                    active
                      ? sort.dir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : c.sortValue
                        ? 'none'
                        : undefined
                  }
                  className={cn(
                    'border-b border-line px-2 py-2 font-medium',
                    c.align === 'right' && 'text-right',
                    c.className,
                  )}
                >
                  {c.sortValue ? (
                    <span className="inline-flex items-center gap-1">
                      {label}
                      <button
                        type="button"
                        onClick={() => toggle(c.key)}
                        aria-label={strings.ui.sortBy(c.header)}
                        className="rounded p-0.5 hover:bg-slate-2"
                      >
                        {active ? (
                          sort.dir === 'asc' ? (
                            <ArrowUp aria-hidden="true" className="size-3" />
                          ) : (
                            <ArrowDown aria-hidden="true" className="size-3" />
                          )
                        ) : (
                          <ArrowDown aria-hidden="true" className="size-3 opacity-30" />
                        )}
                      </button>
                    </span>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const href = rowHref?.(row);
            return (
              <tr
                key={rowKey(row)}
                data-testid={rowTestId}
                {...rowAttrs?.(row)}
                className={cn('border-t border-line', href && 'cursor-pointer hover:bg-slate-2')}
                onClick={
                  href
                    ? (e) => {
                        if (!(e.target as HTMLElement).closest('a,button'))
                          window.location.assign(href);
                      }
                    : undefined
                }
              >
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={cn('px-2 py-1.5', c.align === 'right' && 'text-right', c.className)}
                  >
                    {href && (c.primary ?? i === 0) ? (
                      <a
                        href={href}
                        className="font-medium text-chalk underline-offset-2 hover:underline"
                      >
                        {c.cell(row)}
                      </a>
                    ) : (
                      c.cell(row)
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
