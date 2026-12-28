'use client';

/** The search the URL describes, its page of rows, and re-sorting it. */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchPlayerSearch, type PlayerSearchPage } from '@/lib/api';
import { resolveSort, searchKey, toSearchParams } from '@/lib/home-params';
import { useHomeParams } from '@/lib/use-home-params';
import type { AriaSort, SortColumn } from './ResultsHead';

export function useResultsSearch(dataVersion: string, initialPage: PlayerSearchPage | null) {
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

  const ariaSort = (column: SortColumn): AriaSort =>
    currentSort === column ? (params.dir === 'asc' ? 'ascending' : 'descending') : 'none';

  return { params, setParams, query, currentSort, sortBy, ariaSort };
}
