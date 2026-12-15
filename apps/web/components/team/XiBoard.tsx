import { shortName } from '@scoutlens/shared';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { displayName } from '@/lib/format';
import type { SquadLineup } from '@/lib/api';
import { strings } from '@/lib/strings';

/** The pitch in portrait on a 68 x 100 grid: own goal at the bottom, as the lineup coordinates are. */
export function PitchLines() {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 0.5 } as const;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 68 100"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full text-line-strong"
    >
      <rect x="0.5" y="0.5" width="67" height="99" rx="1" {...line} />
      <path d="M0.5 50h67" {...line} />
      <circle cx="34" cy="50" r="9.15" {...line} />
      <rect x="13.8" y="0.5" width="40.4" height="16" {...line} />
      <rect x="24.8" y="0.5" width="18.4" height="5.5" {...line} />
      <rect x="13.8" y="83.5" width="40.4" height="16" {...line} />
      <rect x="24.8" y="94" width="18.4" height="5.5" {...line} />
    </svg>
  );
}

/**
 * The team's most-used eleven as magnets on a pitch, from the lineup the squad lab uses, in the
 * formation the team used most (named on the plate). Each magnet links to the player. A team with
 * no recorded formation gets a standard shape and the caption says so. A slot the team did not
 * fill is left empty rather than invented.
 */
export function XiBoard({ lineup, comp }: { lineup: SquadLineup; comp: string }) {
  const T = strings.teams.xi;
  const placed = lineup.slots.flatMap((s) => (s.player ? [{ slot: s, player: s.player }] : []));
  if (placed.length === 0) return null;
  const recorded = lineup.slots.some((s) => Boolean(s.position));
  return (
    <figure data-testid="xi-board" className="space-y-3">
      <div
        role="group"
        aria-label={T.label(lineup.name)}
        className="relative mx-auto aspect-[68/100] w-full max-w-72 rounded-board bg-slate-2"
      >
        <PitchLines />
        {recorded && (
          <span
            data-testid="xi-formation"
            className="num absolute bottom-2 start-2 rounded-token bg-slate px-2 py-1 text-sm font-semibold text-chalk"
          >
            {T.formationLabel(lineup.formation)}
          </span>
        )}
        {placed.map(({ slot, player }) => {
          const name = displayName(player);
          return (
            <div
              key={slot.slot_id}
              className="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            >
              <MagnetToken
                name={name}
                tone="red"
                size="md"
                href={`/players/${player.player_id}?comp=${encodeURIComponent(comp)}`}
                label={T.open(name)}
              />
              <span
                aria-hidden="true"
                className="text-center text-sm font-medium leading-tight [-webkit-text-stroke:6px_var(--slate-2)] [paint-order:stroke_fill]"
                // The halo (a stroke in the pitch colour painted under the fill) keeps the name readable over pitch lines in both themes.
              >
                {shortName(player)}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="mx-auto max-w-72 text-center text-sm text-chalk-2">
        {recorded ? T.caption(lineup.formation, lineup.matches) : T.captionFixed}
      </figcaption>
    </figure>
  );
}
