'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useState } from 'react';
import type { PositionGroupId } from '@scoutlens/shared';
import { EmptyState } from '@/components/ui/EmptyState';
import { fetchSimilar, type SimilarResult } from '@/lib/api';
import { similarKey, similarParsers, toSimilarFilters } from '@/lib/similar-params';
import { strings } from '@/lib/strings';
import { RoleExplorer } from './RoleExplorer';
import { describeActiveFilters, SimilarList } from './SimilarList';

const FIELD = 'rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink';

function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Similar-players body. Filters live in the URL; the list refetches on change and keeps the
 * previous rows while it does. The "other competitions" box is disabled, with the API's reason
 * beside it, when only one competition is loaded: a control that does nothing must say why.
 */
export function SimilarView({
  playerId,
  comp,
  position,
  dataVersion,
  initialResult,
  initialKey,
}: {
  playerId: number;
  comp: string;
  position: PositionGroupId | null;
  dataVersion: string;
  initialResult: SimilarResult | null;
  /** similarKey() of the filters the server rendered, so its result is only reused for them. */
  initialKey: string;
}) {
  const [params, setParams] = useQueryStates(similarParsers, { history: 'replace' });
  const filters = toSimilarFilters(params, comp);
  const key = similarKey(filters);
  const [firstKey] = useState(initialKey);

  const query = useQuery({
    queryKey: ['similar', dataVersion, playerId, key],
    queryFn: () => fetchSimilar(playerId, filters),
    initialData: key === firstKey ? (initialResult ?? undefined) : undefined,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const result = query.data;
  const other = result?.filters.other_comps_only;
  const otherDisabled = other ? !other.available : false;

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-3" aria-label={strings.similar.filtersLabel} onSubmit={(e) => e.preventDefault()}>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          {strings.similar.maxAge}
          <input
            type="number"
            min={10}
            max={60}
            inputMode="numeric"
            className={`${FIELD} w-24`}
            value={params.maxAge ?? ''}
            onChange={(e) => void setParams({ maxAge: toNumber(e.target.value) })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          {strings.similar.maxMinutes}
          <input
            type="number"
            min={1}
            max={10000}
            step={100}
            inputMode="numeric"
            className={`${FIELD} w-32`}
            value={params.maxMinutes ?? ''}
            onChange={(e) => void setParams({ maxMinutes: toNumber(e.target.value) })}
          />
        </label>
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={params.otherCompsOnly && !otherDisabled}
              disabled={otherDisabled}
              aria-describedby={otherDisabled ? 'other-comps-reason' : undefined}
              onChange={(e) => void setParams({ otherCompsOnly: e.target.checked ? true : null })}
            />
            {strings.similar.otherComps}
          </label>
          {otherDisabled && (
            <p id="other-comps-reason" className="max-w-md text-xs text-ink-muted">
              {strings.similar.otherCompsUnavailable}: {other?.reason}
            </p>
          )}
        </div>
      </form>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3" aria-busy={query.isFetching}>
          {query.isError && !result ? (
            <div role="alert" className="rounded-lg border border-negative/50 p-4">
              <p className="font-medium text-negative">{strings.similar.errorTitle}</p>
              <p className="mt-1 text-sm text-ink-muted">{strings.similar.errorBody}</p>
              <button type="button" onClick={() => void query.refetch()} className="mt-3 rounded-md border border-line px-3 py-1 text-sm hover:bg-surface-raised">
                {strings.similar.retry}
              </button>
            </div>
          ) : !result ? (
            <p className="text-sm text-ink-muted">{strings.home.loading}</p>
          ) : !result.available ? (
            <EmptyState title={strings.similar.unavailableTitle}>{result.reason ?? strings.similar.unavailableTitle}</EmptyState>
          ) : result.results.length === 0 ? (
            <EmptyState title={strings.similar.noMatchTitle}>{strings.similar.noMatch(describeActiveFilters(result.filters))}</EmptyState>
          ) : (
            <>
              <p className="text-sm text-ink-muted" aria-live="polite">
                {strings.similar.poolLine(result.pool_size, result.results.length, result.dimensions)}
              </p>
              <SimilarList result={result} />
            </>
          )}
          {result && result.caveats.length > 0 && (
            <ul className="text-xs text-ink-muted">
              {result.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
        <RoleExplorer comp={comp} position={position} ownRoleId={result?.role_id ?? null} dataVersion={dataVersion} />
      </div>
    </div>
  );
}
