'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { fetchRoles, type RoleSummary } from '@/lib/api';
import type { PositionGroupId } from '@scoutlens/shared';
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
 * marked. Labels are hand-written from the centroids, so this panel also shows the evidence
 * (defining metrics, closest players) a reader needs to judge them.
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
      className="rounded-lg border border-line bg-surface p-4"
      data-testid="role-explorer"
    >
      <h2 id="role-explorer-title" className="font-medium">
        {strings.similar.explorerTitle}
      </h2>
      {position === null || query.data?.roles.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">
          {query.data?.empty_reason ?? strings.similar.explorerUnavailable}
        </p>
      ) : query.isError ? (
        <p role="alert" className="mt-2 text-sm text-negative">
          {strings.similar.explorerError}
        </p>
      ) : !query.data ? (
        <p className="mt-2 text-sm text-ink-muted">{strings.home.loading}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {query.data.roles.map((role) => (
            <li
              key={`${role.position_group}-${role.role_id}`}
              data-testid="role-item"
              data-own={role.role_id === ownRoleId || undefined}
              className="text-sm"
            >
              <p className="font-medium">
                {role.role_label}
                <span className="ml-2 text-xs font-normal text-ink-muted">
                  {strings.similar.explorerSize(role.size)}
                </span>
                {role.role_id === ownRoleId && (
                  <span className="ml-2 rounded-full border border-line px-2 text-xs">
                    {strings.similar.explorerThis}
                  </span>
                )}
              </p>
              <p className="text-xs text-ink-muted">
                {strings.similar.explorerTop}: {topMetrics(role).join(', ')}
              </p>
              <p className="text-xs text-ink-muted">
                {strings.similar.explorerExemplars}:{' '}
                {role.exemplars.map((e, i) => (
                  <span key={e.player_id}>
                    {i > 0 && ', '}
                    <Link
                      href={`/players/${e.player_id}?comp=${encodeURIComponent(comp)}`}
                      className="text-brand-500 hover:underline"
                    >
                      {displayName(e)}
                    </Link>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
