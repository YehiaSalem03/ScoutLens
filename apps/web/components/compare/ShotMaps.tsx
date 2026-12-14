'use client';

import type { Card } from '@scoutlens/shared';
import { ShotMap } from '@/components/pitch/ShotMap';
import { strings } from '@/lib/strings';

/**
 * One shot map per compared player, drawn side by side on identical pitches so the eye can
 * compare where the chances came from. Rows carry `player_id`. Penalties are left out of the map
 * and of the header's counts, so a taker is not credited with a chance he did not create; the
 * headers say "non-penalty" because that is what they count.
 */
export function ShotMaps({ card }: { card: Card }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {card.series.map((s) => {
        const id = typeof s.player_id === 'number' ? s.player_id : null;
        const name = typeof s.name === 'string' ? s.name : strings.compare.unknownPlayer(id ?? 0);
        const rows = card.rows.filter((r) => r.player_id === id && r.is_penalty !== true);
        const goals = rows.filter((r) => r.is_goal === true).length;
        const xg = rows.reduce((sum, r) => sum + (typeof r.xg === 'number' ? r.xg : 0), 0);
        const scored = rows.some((r) => typeof r.xg === 'number');
        return (
          <figure key={id ?? name} data-testid="shot-map-player" className="space-y-2">
            <figcaption className="text-base font-medium text-chalk">
              {strings.compare.shotsSummary(name, rows.length, goals, scored ? xg : null)}
            </figcaption>
            <ShotMap rows={rows} />
          </figure>
        );
      })}
    </div>
  );
}
