'use client';

import type { Card } from '@scoutlens/shared';
import { ShotMap } from '@/components/pitch/ShotMap';
import { strings } from '@/lib/strings';

/**
 * One shot map per compared player, drawn side by side on identical pitches so the eye can
 * compare where the chances came from. Rows carry `player_id`; the series line gives each
 * player's totals (which are for ALL their shots, even when the map is capped).
 */
export function ShotMaps({ card }: { card: Card }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {card.series.map((s) => {
        const id = typeof s.player_id === 'number' ? s.player_id : null;
        const name = typeof s.name === 'string' ? s.name : strings.compare.unknownPlayer(id ?? 0);
        const rows = card.rows.filter((r) => r.player_id === id);
        return (
          <figure key={id ?? name} data-testid="shot-map-player" className="space-y-2">
            <figcaption className="text-sm font-medium">
              {strings.compare.shotsSummary(
                name,
                typeof s.shots === 'number' ? s.shots : rows.length,
                typeof s.goals === 'number' ? s.goals : 0,
                typeof s.xg === 'number' ? s.xg : null,
              )}
            </figcaption>
            <ShotMap rows={rows} />
          </figure>
        );
      })}
    </div>
  );
}
