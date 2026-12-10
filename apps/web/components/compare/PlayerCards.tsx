'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { RoleBadge } from '@/components/similar/RoleBadge';
import { IconButton } from '@/components/ui/Button';
import { seriesColor } from '@/lib/chart-theme';
import { positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import type { ComparedPlayerInfo } from './MetricTable';

export interface PlayerCardData {
  playerId: number;
  name: string;
  info: ComparedPlayerInfo | undefined;
  leads: number | null;
}

/**
 * One card per compared player, side by side. The top edge is the player's colour, the same
 * colour as their line on the radar and their bars in the metric table; the name is repeated in
 * every table row, so the colour is a convenience and never the only way to tell players apart.
 */
export function PlayerCards({
  players,
  comp,
  totalMetrics,
  onRemove,
}: {
  players: readonly PlayerCardData[];
  comp: string | undefined;
  totalMetrics: number;
  onRemove: (playerId: number) => void;
}) {
  return (
    <ul
      aria-label={strings.compare.selectedLabel}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {players.map((p, i) => (
        <li
          key={p.playerId}
          data-testid="compare-chip"
          style={{ borderTopColor: seriesColor(i) }}
          className="flex items-start justify-between gap-2 rounded-lg border border-t-4 border-line bg-surface p-3"
        >
          <div className="min-w-0 space-y-1">
            <Link
              href={`/players/${p.playerId}${comp ? `?comp=${encodeURIComponent(comp)}` : ''}`}
              aria-label={strings.compare.viewProfile(p.name)}
              className="block truncate text-base font-semibold text-ink hover:underline"
            >
              {p.name}
            </Link>
            {p.info && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                <span>{p.info.teamName ?? '–'}</span>
                {p.info.positionGroup && <Badge>{positionLabel(p.info.positionGroup)}</Badge>}
                {p.info.roleLabel && <RoleBadge label={p.info.roleLabel} />}
                {p.info.minutes != null && <span>{Math.round(p.info.minutes)} min</span>}
              </p>
            )}
            {p.leads !== null && totalMetrics > 0 && (
              <p className="text-sm font-medium text-ink">
                {strings.compare.leads(p.leads, totalMetrics)}
              </p>
            )}
          </div>
          <IconButton label={strings.compare.remove(p.name)} onClick={() => onRemove(p.playerId)}>
            <X aria-hidden="true" className="size-4" />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}
