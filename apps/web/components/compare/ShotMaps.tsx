'use client';

import type { Card } from '@scoutlens/shared';
import type { CSSProperties } from 'react';
import { BoardShotMap } from '@/components/pitch/BoardShotMap';
import { readShots } from '@/components/pitch/parse';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { strings } from '@/lib/strings';
import { MAGNET_TONES } from './tones';

const L = strings.compare.shotLegend;

/**
 * One chalk shot map per compared player, drawn side by side on identical attacking thirds so the
 * eye can compare where the chances came from. A goal is filled in the player's own colour (red,
 * blue, yellow, the colour of his magnet, radar line and bars), every other shot is a chalk
 * outline, and size is xG; one legend serves all the maps. Penalties are left out of the map and of
 * the header's counts, so a taker is not credited with a chance he did not create. The board map
 * fills goals with the first chart colour, so the second and third figures rebind that variable to the player's (the first already is).
 */
export function ShotMaps({ card }: { card: Card }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {card.series.map((s, i) => {
          const id = typeof s.player_id === 'number' ? s.player_id : null;
          const name = typeof s.name === 'string' ? s.name : strings.compare.unknownPlayer(id ?? 0);
          const rows = card.rows.filter((r) => r.player_id === id && r.is_penalty !== true);
          const shots = readShots(rows);
          const goals = shots.filter((p) => p.cls === 'goal').length;
          const scored = shots.some((p) => p.xg !== null);
          const xg = shots.reduce((sum, p) => sum + (p.xg ?? 0), 0);
          return (
            <div
              key={id ?? name}
              data-testid="shot-map-player"
              style={
                i > 0
                  ? ({ '--chart-1': `var(--chart-${(i % 3) + 1})` } as CSSProperties)
                  : undefined
              }
              className="space-y-2 [&_figcaption]:hidden"
            >
              <p className="flex items-center gap-2 text-base font-medium text-chalk">
                <span aria-hidden="true" className="shrink-0">
                  <MagnetToken name={name} tone={MAGNET_TONES[i] ?? 'neutral'} size="sm" />
                </span>
                {strings.compare.shotsSummary(name, shots.length, goals, scored ? xg : null)}
              </p>
              <BoardShotMap shots={shots} />
            </div>
          );
        })}
      </div>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-chalk-2">
        <span>
          <span aria-hidden="true">●</span> {L.goal}
        </span>
        <span>
          <span aria-hidden="true">○</span> {L.miss}
        </span>
        <span>{L.size}</span>
      </p>
    </div>
  );
}
