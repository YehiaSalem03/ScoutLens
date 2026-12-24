'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchRoles, type RoleSummary } from '@/lib/api';
import type { PositionGroupId } from '@scoutlens/shared';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { Skeleton } from '@/components/ui/Skeleton';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';

/** Defining metrics listed per role: the highest-z few say what the role is. */
const TOP_METRICS = 3;

export function topMetrics(role: RoleSummary): string[] {
  return [...role.centroid]
    .sort((a, b) => b.z - a.z)
    .slice(0, TOP_METRICS)
    .map((c) => c.label);
}

/**
 * Roles of the player's position group in their competition-season, with the player's own role
 * marked, drawn as lanes: the role, its defining metrics and its closest players as magnets that
 * link to them. Labels are hand-written from the centroids, so each lane shows the evidence a
 * reader needs to judge it.
 */
export function RoleExplorer({
  comp,
  position,
  ownRoleId,
  dataVersion,
}: {
  comp: string;
  position: PositionGroupId | null;
  ownRoleId: number | null;
  dataVersion: string;
}) {
  const query = useQuery({
    queryKey: ['roles', dataVersion, comp, position],
    queryFn: () => fetchRoles(comp, position),
    enabled: position !== null,
    staleTime: Infinity,
    retry: false,
  });

  return (
    <section
      aria-labelledby="role-explorer-title"
      data-testid="role-explorer"
      className="space-y-3"
    >
      <h2 id="role-explorer-title" className="text-lg">
        {strings.similar.explorerTitle}
      </h2>
      {position === null || query.data?.roles.length === 0 ? (
        <p className="text-base text-chalk-2">
          {query.data?.empty_reason ?? strings.similar.explorerUnavailable}
        </p>
      ) : query.isError ? (
        <p role="alert" className="text-base text-danger">
          {strings.similar.explorerError}
        </p>
      ) : !query.data ? (
        <div aria-busy="true" className="space-y-3">
          <span className="sr-only">{strings.similar.explorerLoading}</span>
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <ul className="grid gap-3">
          {query.data.roles.map((role) => {
            const own = role.role_id === ownRoleId;
            return (
              <li
                key={`${role.position_group}-${role.role_id}`}
                data-testid="role-item"
                data-own={own || undefined}
                className={`space-y-2 rounded-board border-l-4 bg-slate p-4 ${own ? 'border-magnet-red' : 'border-line'}`}
              >
                <p className="text-base font-semibold">
                  {role.role_label}
                  <span className="ml-2 text-sm font-normal text-chalk-2">
                    {strings.similar.explorerSize(role.size)}
                  </span>
                  {own && (
                    <span className="ml-2 inline-block whitespace-nowrap rounded-token border border-line-strong px-2 text-sm font-normal">
                      {strings.similar.explorerThis}
                    </span>
                  )}
                </p>
                <p className="text-sm text-chalk-2">
                  {strings.similar.explorerTop}: {topMetrics(role).join(', ')}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-chalk-2">{strings.similar.explorerExemplars}:</span>
                  <ul className="flex flex-wrap gap-2">
                    {role.exemplars.map((e) => (
                      <li key={e.player_id}>
                        <MagnetToken
                          name={displayName(e)}
                          tone={own ? 'red' : 'neutral'}
                          size="md"
                          href={`/players/${e.player_id}?comp=${encodeURIComponent(comp)}`}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
