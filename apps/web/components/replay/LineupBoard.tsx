import Link from 'next/link';
import { MagnetDrop } from '@/components/motion/MagnetDrop';
import { MagnetToken, type MagnetTone } from '@/components/ui/MagnetToken';
import type { MatchDetail } from '@/lib/api';
import { shortName } from '@scoutlens/shared';
import { displayName } from '@/lib/format';
import { playerHref } from './follow-model';
import { strings } from '@/lib/strings';
import { layoutXi } from './xi-layout';

const P = strings.replay.preKickoff;

/** The pitch in portrait on a 68 x 100 grid, the attacking end at the top. */
function PitchLines() {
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

/** Seconds between one magnet landing and the next, the latest any of them starts, and the wait before the away board. */
const DROP_GAP = 0.06;
const DROP_CAP = 0.66;
const AWAY_WAIT = 0.2;

/** When each magnet lands: the goalkeeper first, then by line up the pitch, from `base` seconds. */
export function dropDelays(
  placed: readonly { player: { player_id: number }; y: number }[],
  base: number,
): Map<number, number> {
  // Own goal is at the bottom (y = 100): the goalkeeper drops first, then defence, midfield, attack.
  return new Map(
    [...placed]
      .sort((a, b) => b.y - a.y)
      .map(({ player }, i) => [player.player_id, base + Math.min(i * DROP_GAP, DROP_CAP)]),
  );
}

function TeamBoard({
  teamName,
  players,
  tone,
  comp,
  formation,
  dropBase,
}: {
  teamName: string;
  players: MatchDetail['lineups']['home'];
  formation: string | null;
  tone: MagnetTone;
  comp: string;
  /** Seconds to wait before the first magnet lands. */
  dropBase: number;
}) {
  const placed = layoutXi(players);
  const dropDelay = dropDelays(placed, dropBase);
  return (
    <section data-testid="prematch-team" aria-label={P.xiLabel(teamName)} className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg">
        <span
          aria-hidden="true"
          className={`size-3 rounded-token ${tone === 'red' ? 'bg-magnet-red' : 'bg-magnet-blue'}`}
        />
        {teamName}
        {formation && (
          <span
            data-testid="prematch-formation"
            className="num ms-auto whitespace-nowrap rounded-token bg-slate-2 px-2 py-0.5 text-sm font-semibold text-chalk-2"
          >
            {P.formation(formation)}
          </span>
        )}
      </h2>
      {placed.length === 0 ? (
        <p className="text-base text-chalk-2">{P.noLineup}</p>
      ) : (
        <div className="relative mx-auto aspect-[68/100] w-full max-w-[22rem] rounded-board sm:max-w-80 bg-slate-2">
          <PitchLines />
          {placed.map(({ player, x, y }) => {
            const name = displayName(player);
            return (
              // One link per player: the disc and the name under it are the same tab stop.
              <Link
                key={player.player_id}
                href={playerHref(player.player_id, comp)}
                className="group absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1"
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <MagnetDrop delay={dropDelay.get(player.player_id) ?? dropBase}>
                  <MagnetToken name={name} tone={tone} size="md" label={P.openProfile(name)} />
                </MagnetDrop>
                <span
                  aria-hidden="true"
                  className="text-center text-sm font-medium leading-tight text-chalk max-sm:tracking-tight sm:break-words group-hover:underline [-webkit-text-stroke:6px_var(--slate-2)] [paint-order:stroke_fill]"
                >
                  {shortName(player)}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** The final score as two magnets between the team names (home red, away blue). */
export function FinalScore({ match }: { match: MatchDetail }) {
  const { home, away, home_score: hs, away_score: as } = match;
  const scored = hs !== null && as !== null;
  return (
    <section
      aria-label={scored ? P.finalScoreLabel(home.name, hs, as, away.name) : P.noScore}
      className="rounded-board border border-line bg-slate p-4"
    >
      <div aria-hidden="true" className="flex items-center justify-between gap-4">
        <p className="min-w-0 flex-1 text-end text-lg font-semibold leading-tight">{home.name}</p>
        {scored ? (
          <p
            data-testid="prematch-score"
            className="num flex items-center gap-2 text-3xl font-bold"
          >
            <span className="inline-flex size-14 items-center justify-center rounded-token bg-magnet-red text-magnet-ink shadow-magnet">
              {hs}
            </span>
            <span className="inline-flex size-14 items-center justify-center rounded-token bg-magnet-blue text-magnet-ink shadow-magnet">
              {as}
            </span>
          </p>
        ) : (
          <p className="w-32 text-center text-base text-chalk-2">{P.noScore}</p>
        )}
        <p className="min-w-0 flex-1 text-lg font-semibold leading-tight">{away.name}</p>
      </div>
      {scored && (
        <p aria-hidden="true" className="mt-2 text-center text-base text-chalk-2">
          {P.finalScore}
        </p>
      )}
    </section>
  );
}

/** Both starting line-ups, side by side on desktop and stacked on a phone. */
export function LineupBoards({ match }: { match: MatchDetail }) {
  const { home, away } = match;
  return (
    <div
      aria-label={P.boardLabel(home.name, away.name)}
      role="group"
      className="grid gap-8 md:grid-cols-2"
    >
      <TeamBoard
        teamName={home.name}
        players={match.lineups.home}
        formation={match.formations?.home ?? null}
        tone="red"
        comp={match.comp_season}
        dropBase={0}
      />
      <TeamBoard
        teamName={away.name}
        players={match.lineups.away}
        formation={match.formations?.away ?? null}
        tone="blue"
        comp={match.comp_season}
        dropBase={AWAY_WAIT}
      />
    </div>
  );
}
