'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { TiltCard } from '@/components/motion/TiltCard';
import { useRadarFocus } from '@/components/pitch/radar-focus';
import { RoleBadge } from '@/components/similar/RoleBadge';
import { Badge } from '@/components/ui/Badge';
import { IconButton } from '@/components/ui/Button';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import type { ComparedPlayerInfo } from './MetricTable';
import { MAGNET_TONES } from './tones';

export interface PlayerCardData {
  playerId: number;
  name: string;
  info: ComparedPlayerInfo | undefined;
  leads: number | null;
}

/** Seconds between one player's magnet dropping and the next one's: red, then blue, then yellow. */
const DROP_STAGGER = 0.12;

/**
 * The column heads of the comparison: one per player, each led by a magnet in the player's colour
 * (red, blue, yellow), the same colour as their line on the radar and their bars in the metric
 * table. The name is repeated in every table row, so the colour is a convenience and never the
 * only way to tell players apart.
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
  // Pointing at or tabbing into a card tells the radar which overlay to keep bright.
  const { setFocused } = useRadarFocus();
  return (
    <ul
      aria-label={strings.compare.selectedLabel}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {players.map((p, i) => (
        <li
          key={p.playerId}
          data-testid="compare-chip"
          onPointerEnter={() => setFocused(i)}
          onPointerLeave={() => setFocused(null)}
          onFocus={() => setFocused(i)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null);
          }}
        >
          <TiltCard className="flex items-start gap-3 rounded-board border border-line bg-slate p-3">
            {/* The name sits next to the magnet, so the disc is only a picture of it. */}
            <span aria-hidden="true" className="shrink-0">
              <MagnetDrop delay={i * DROP_STAGGER}>
                <MagnetToken name={p.name} tone={MAGNET_TONES[i] ?? 'neutral'} size="lg" />
              </MagnetDrop>
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                href={`/players/${p.playerId}${comp ? `?comp=${encodeURIComponent(comp)}` : ''}`}
                aria-label={strings.compare.viewProfile(p.name)}
                className="block break-words text-lg font-semibold leading-tight text-chalk hover:underline"
              >
                {p.name}
              </Link>
              {p.info && (
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-chalk-2">
                  <span>{p.info.teamName ?? '–'}</span>
                  {p.info.positionGroup && <Badge>{positionLabel(p.info.positionGroup)}</Badge>}
                  {p.info.roleLabel && <RoleBadge label={p.info.roleLabel} />}
                  {p.info.minutes != null && <span>{Math.round(p.info.minutes)} min</span>}
                </p>
              )}
              {p.leads !== null && totalMetrics > 0 && (
                <p className="text-base font-medium text-chalk">
                  {strings.compare.leads(p.leads, totalMetrics)}
                </p>
              )}
            </div>
            <IconButton
              label={strings.compare.remove(p.name)}
              onClick={() => {
                // The card vanishes under the pointer, so no leave event will clear the dimming.
                setFocused(null);
                onRemove(p.playerId);
              }}
            >
              <X aria-hidden="true" className="size-4" />
            </IconButton>
          </TiltCard>
        </li>
      ))}
    </ul>
  );
}
