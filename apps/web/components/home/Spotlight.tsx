import Link from 'next/link';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { TiltCard } from '@/components/motion/TiltCard';
import { MagnetToken, type MagnetTone } from '@/components/ui/MagnetToken';
import { displayName, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';
import type { SpotlightPlayer } from './spotlight-picks';

const TONES: readonly MagnetTone[] = ['red', 'blue', 'yellow'];
/** Seconds between one magnet landing and the next. */
const DROP_GAP = 0.12;

/**
 * The three players with the most non-penalty goals, as magnets on the board. Each row is one
 * link to the profile; the magnet is a picture of the name beside it, so it is hidden from
 * assistive tech rather than read twice. The magnets drop in one after another, and each card
 * tilts a few degrees towards a mouse pointer (not on touch, not with reduced motion).
 */
export function Spotlight({
  players,
  comp,
}: {
  players: readonly SpotlightPlayer[];
  comp?: string | undefined;
}) {
  const S = strings.home.spotlight;
  if (players.length === 0) return null;
  return (
    <div data-testid="spotlight" className="space-y-4">
      <h2 className="text-lg">{S.label}</h2>
      <ol className="grid gap-3 md:grid-cols-3">
        {players.map(({ row, goals }, i) => {
          const name = displayName(row);
          const href = `/players/${row.player_id}?comp=${encodeURIComponent(comp ?? row.comp_season)}`;
          return (
            <li key={row.player_id}>
              <TiltCard className="rounded-board">
                <Link
                  href={href}
                  className="group flex items-center gap-4 rounded-board p-3 transition-colors duration-(--dur-1) hover:bg-slate-2"
                >
                  <span aria-hidden="true">
                    <MagnetDrop delay={i * DROP_GAP}>
                      <MagnetToken name={name} tone={TONES[i] ?? 'neutral'} size="lg" />
                    </MagnetDrop>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold leading-tight group-hover:underline">
                      {name}
                    </span>
                    <span className="block text-base text-chalk-2">
                      {[
                        row.team_name,
                        row.position_group ? positionLabel(row.position_group) : null,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                    <span className="num block text-base text-chalk">
                      {goals === null ? S.noGoals : S.goals(goals)}
                    </span>
                  </span>
                </Link>
              </TiltCard>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
