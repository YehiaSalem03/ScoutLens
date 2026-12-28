import { shortName } from '@scoutlens/shared';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { displayName } from '@/lib/format';
import type { SquadLineup } from '@/lib/api';
import { strings } from '@/lib/strings';
import { PitchLines } from '@/components/pitch/PortraitPitchLines';

/** Seconds between one magnet landing and the next, and the latest any of them starts. */
const DROP_GAP = 0.06;
const DROP_CAP = 0.66;

/**
 * The team's most-used eleven as magnets on a pitch, from the lineup the squad lab uses, in the
 * formation the team used most (named in the caption). Each magnet links to the player. A team with
 * no recorded formation gets a standard shape and the caption says so. A slot the team did not
 * fill is left empty rather than invented.
 */
export function XiBoard({ lineup, comp }: { lineup: SquadLineup; comp: string }) {
  const T = strings.teams.xi;
  const placed = lineup.slots.flatMap((s) => (s.player ? [{ slot: s, player: s.player }] : []));
  if (placed.length === 0) return null;
  // Own goal is at the bottom (y = 100), so the goalkeeper drops first, then defence, midfield, attack.
  const dropDelay = new Map(
    [...placed]
      .sort((a, b) => b.slot.y - a.slot.y)
      .map(({ slot }, i) => [slot.slot_id, Math.min(i * DROP_GAP, DROP_CAP)] as const),
  );
  const recorded = lineup.slots.some((s) => Boolean(s.position));
  return (
    <figure data-testid="xi-board" className="space-y-3">
      <div
        role="group"
        aria-label={T.label(lineup.name)}
        className="relative mx-auto aspect-[68/100] w-full max-w-[22rem] rounded-board sm:max-w-72 bg-slate-2"
      >
        <PitchLines />
        {placed.map(({ slot, player }) => {
          const name = displayName(player);
          return (
            <div
              key={slot.slot_id}
              className="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            >
              <span className="rounded-token transition-[transform,box-shadow] duration-(--dur-1) motion-safe:focus-within:-translate-y-1 motion-safe:focus-within:shadow-(--glow-red) motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-(--glow-red)">
                <MagnetDrop delay={dropDelay.get(slot.slot_id) ?? 0}>
                  <MagnetToken
                    name={name}
                    tone="red"
                    size="md"
                    href={`/players/${player.player_id}?comp=${encodeURIComponent(comp)}`}
                    label={T.open(name)}
                  />
                </MagnetDrop>
              </span>
              <span
                aria-hidden="true"
                data-slot-label=""
                className="text-center text-sm font-medium leading-tight max-sm:tracking-tight [-webkit-text-stroke:6px_var(--slate-2)] [paint-order:stroke_fill]"
                // The halo (a stroke in the pitch colour painted under the fill) keeps the name readable over pitch lines in both themes.
              >
                {shortName(player)}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="mx-auto max-w-[22rem] text-center text-sm text-chalk-2 sm:max-w-72">
        {recorded ? T.caption(lineup.formation, lineup.matches) : T.captionFixed}
      </figcaption>
    </figure>
  );
}
