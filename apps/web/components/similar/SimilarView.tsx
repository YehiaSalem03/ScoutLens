'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useState } from 'react';
import type { PositionGroupId } from '@scoutlens/shared';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchSimilar, type SimilarResult } from '@/lib/api';
import { quicknessWords } from '@/lib/charts/standing';
import { displayName } from '@/lib/format';
import { similarKey, similarParsers, toSimilarFilters } from '@/lib/similar-params';
import { strings } from '@/lib/strings';
import { RoleExplorer } from './RoleExplorer';
import { describeActiveFilters, SimilarList } from './SimilarList';
import { ErrorState } from '@/components/ui/ErrorState';
import { toNumber } from '@/lib/number-input';

/** Where the player asked about stands for speed on the ball, or that nobody can say. */
function paceOfTarget(result: SimilarResult): string {
  const name = displayName(result);
  const speed = result.speed_on_ball;
  return speed
    ? strings.similar.paceTarget(
        name,
        quicknessWords(speed.percentile, speed.pool_size, strings.similar.pacePool),
      )
    : strings.similar.paceTargetUnknown(name);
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
      <form
        className="flex flex-wrap items-end gap-3"
        aria-label={strings.similar.filtersLabel}
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="flex flex-col gap-1 text-sm text-chalk-2">
          {strings.similar.maxAge}
          <Input
            type="number"
            min={10}
            max={60}
            inputMode="numeric"
            className="w-24!"
            value={params.maxAge ?? ''}
            onChange={(e) => void setParams({ maxAge: toNumber(e.target.value) })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-chalk-2">
          {strings.similar.maxMinutes}
          <Input
            type="number"
            min={1}
            max={10000}
            step={100}
            inputMode="numeric"
            className="w-32!"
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
            <p id="other-comps-reason" className="max-w-md text-sm text-chalk-2">
              {strings.similar.otherCompsUnavailable}: {other?.reason}
            </p>
          )}
        </div>
      </form>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <div className="space-y-3" aria-busy={query.isFetching}>
          {query.isError && !result ? (
            <ErrorState
              title={strings.similar.errorTitle}
              onRetry={() => void query.refetch()}
              retryLabel={strings.similar.retry}
            >
              {strings.similar.errorBody}
            </ErrorState>
          ) : !result ? (
            <div aria-busy="true" className="space-y-2">
              <span className="sr-only">{strings.similar.loading}</span>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
          ) : !result.available ? (
            <EmptyState title={strings.similar.unavailableTitle}>
              {result.reason ?? strings.similar.unavailableTitle}
            </EmptyState>
          ) : result.results.length === 0 ? (
            <EmptyState title={strings.similar.noMatchTitle}>
              {strings.similar.noMatch(describeActiveFilters(result.filters))}
            </EmptyState>
          ) : (
            <>
              <p className="text-base text-chalk-2" aria-live="polite">
                {strings.similar.poolLine(
                  result.pool_size,
                  result.results.length,
                  result.dimensions,
                )}
              </p>
              {result.speed_counted && (
                <p className="max-w-prose text-base text-chalk-2" data-testid="pace-note">
                  {strings.similar.paceCounts} {paceOfTarget(result)}
                </p>
              )}
              <SimilarList result={result} />
            </>
          )}
          {result && result.caveats.length > 0 && (
            <ul className="text-sm text-chalk-2">
              {result.caveats.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
        </div>
        <RoleExplorer
          comp={comp}
          position={position}
          ownRoleId={result?.role_id ?? null}
          dataVersion={dataVersion}
        />
      </div>
    </div>
  );
}
