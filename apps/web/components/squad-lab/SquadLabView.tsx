'use client';

import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useId } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Select } from '@/components/ui/Input';
import { Skeleton } from '@/components/ui/Skeleton';
import { fetchLineup, type SquadLineup } from '@/lib/api';
import { squadLabParsers } from '@/lib/squad-lab-params';
import { strings } from '@/lib/strings';
import { Lab, type ExampleSwap } from './Lab';

export type { ExampleSwap };

export interface TeamOption {
  team_id: number;
  name: string;
}

/**
 * The squad lab body. The team is URL state; slot assignments and sliders are local scratch.
 * The inner `Lab` is keyed by team so switching team starts clean instead of carrying an
 * assignment to a slot that now holds somebody else.
 */
export function SquadLabView({
  dataVersion,
  teams,
  competitionCount,
  initialLineup,
  example,
}: {
  dataVersion: string;
  teams: readonly TeamOption[];
  competitionCount: number;
  initialLineup: SquadLineup | null;
  example: ExampleSwap | null;
}) {
  const [params, setParams] = useQueryStates(squadLabParsers, { history: 'push' });
  const selectId = useId();
  const T = strings.squadLab;
  const team = params.team;
  const comp = params.comp ?? undefined;

  const lineup = useQuery({
    queryKey: ['lineup', dataVersion, team, comp ?? ''],
    queryFn: () => fetchLineup(team as number, comp),
    enabled: team !== null,
    // Immutable within one data version (same rule as Providers), so never refetch on mount.
    staleTime: Infinity,
    // The server rendered the URL we hydrated with, so its lineup belongs to that URL only.
    ...(initialLineup &&
    initialLineup.team_id === team &&
    (!comp || comp === initialLineup.comp_season)
      ? { initialData: initialLineup }
      : {}),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={selectId} className="text-base">
          {T.teamLabel}
        </label>
        <Select
          id={selectId}
          value={team ?? ''}
          onChange={(e) =>
            void setParams({
              team: e.target.value === '' ? null : Number(e.target.value),
              comp: null,
              example: null,
              // A scenario from a link waits for a first team; moving between teams starts clean.
              ...(team === null ? {} : { a: null, ms: null, fr: null }),
            })
          }
        >
          <option value="">{T.pickTeam}</option>
          {teams.map((t) => (
            <option key={t.team_id} value={t.team_id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>
      {team === null ? (
        <EmptyState title={T.noTeamTitle}>
          {T.noTeamBody}
          {params.a && params.a.length > 0 && (
            <span className="mt-2 block" data-testid="link-pending">
              {T.fromLinkPending(params.a.length)}
            </span>
          )}
        </EmptyState>
      ) : lineup.data === undefined ? (
        lineup.isError ? (
          <ErrorState
            title={T.lineupErrorTitle}
            onRetry={() => void lineup.refetch()}
            retryLabel={T.retry}
          >
            {T.errorBody}
          </ErrorState>
        ) : (
          <div
            role="status"
            aria-busy="true"
            aria-label={T.loading}
            className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"
          >
            <Skeleton className="mx-auto aspect-[68/100] w-full max-w-xl" />
            <Skeleton className="h-64" />
          </div>
        )
      ) : lineup.data === null ? (
        <EmptyState title={T.teamUnknownTitle}>{T.teamUnknownBody}</EmptyState>
      ) : (
        <Lab
          key={`${lineup.data.team_id}|${lineup.data.comp_season}`}
          lineup={lineup.data}
          dataVersion={dataVersion}
          competitionCount={competitionCount}
          example={params.example && example?.slotId ? example : null}
        />
      )}
    </div>
  );
}
