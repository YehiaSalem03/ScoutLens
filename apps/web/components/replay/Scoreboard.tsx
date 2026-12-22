'use client';

import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import type { ReplayFrame } from '@/lib/api';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { formatClock } from './replay-model';
import type { ReplaySpeed } from './replay-speed';
import { RollingClock, RollingScore } from './ScoreDigits';

type Side = 'home' | 'away';

/** How long a scoring side's name block glows, in ms. */
const GLOW_MS = 1000;

/** A soft halo hugging the scoring side's name or digit, once. */
function GoalGlow({ side, testId = 'score-glow' }: { side: Side; testId?: string }) {
  return (
    <m.span
      aria-hidden="true"
      data-testid={testId}
      data-side={side}
      className={`pointer-events-none absolute -inset-x-2 -inset-y-1 rounded-token ${side === 'home' ? 'shadow-(--glow-red)' : 'shadow-(--glow-blue)'}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: [0, 1, 1, 0] }}
      transition={{ duration: GLOW_MS / 1000, times: [0, 0.15, 0.6, 1], ease: 'easeOut' }}
    />
  );
}

/**
 * Score, clock and running xG. Before the first frame it shows 0-0 at 0:00, never a blank. The
 * digits roll when they change and the scoring side's name and digit glow once; `scoreline` and `clock`
 * always hold the plain text (visually hidden while the rolling copy is the one on screen), which
 * is what tests and screen readers read. With reduced motion the plain text is all there is.
 */
export function Scoreboard({
  home,
  away,
  frame,
  speed = 1,
}: {
  home: string;
  away: string;
  frame: ReplayFrame | null;
  /** The replay speed: the faster it runs, the quicker the digits roll. */
  speed?: ReplaySpeed;
}) {
  const reduced = useReducedMotion();
  const score = frame?.score ?? { home: 0, away: 0 };
  const minute = frame?.minute ?? 0;
  const second = frame?.second ?? 0;
  const clock = frame ? formatClock(minute, second) : '0:00';

  // A goal is the score going up. Adjusted while rendering (not in an effect) so the glow starts
  // with the frame that scored; scrubbing back lowers the score and glows nothing.
  const [seen, setSeen] = useState({ home: score.home, away: score.away });
  const [glow, setGlow] = useState<{ side: Side; n: number } | null>(null);
  if (seen.home !== score.home || seen.away !== score.away) {
    setSeen({ home: score.home, away: score.away });
    const scored: Side | null =
      score.home > seen.home ? 'home' : score.away > seen.away ? 'away' : null;
    if (scored && !reduced) setGlow((g) => ({ side: scored, n: (g?.n ?? 0) + 1 }));
  }
  const glowN = glow?.n;
  useEffect(() => {
    if (glowN === undefined) return;
    const id = setTimeout(() => setGlow(null), GLOW_MS);
    return () => clearTimeout(id);
  }, [glowN]);

  const digitGlow = glow && <GoalGlow key={glow.n} side={glow.side} testId="score-digit-glow" />;

  const plainScore = `${score.home} - ${score.away}`;
  return (
    <section
      data-testid="scoreboard"
      aria-label={strings.replay.scoreboardLabel(home, score.home, score.away, away, clock)}
      className="rounded-board border border-line bg-slate p-4"
    >
      <div className="flex items-center justify-between gap-4" aria-hidden="true">
        <p className="flex min-w-0 flex-1 justify-end text-end text-lg font-semibold leading-tight">
          <span className="relative flex min-w-0 items-center gap-2">
            {glow?.side === 'home' && <GoalGlow key={glow.n} side="home" />}
            {home}
            <span className="size-3 shrink-0 rounded-token bg-magnet-red" />
          </span>
        </p>
        <p className="num relative text-3xl font-bold">
          {reduced ? (
            <span data-testid="scoreline">{plainScore}</span>
          ) : (
            <>
              <RollingScore
                home={score.home}
                away={score.away}
                speed={speed}
                homeGlow={glow?.side === 'home' && digitGlow}
                awayGlow={glow?.side === 'away' && digitGlow}
              />
              <span data-testid="scoreline" className="sr-only">
                {plainScore}
              </span>
            </>
          )}
        </p>
        <p className="flex min-w-0 flex-1 text-lg font-semibold leading-tight">
          <span className="relative flex min-w-0 items-center gap-2">
            {glow?.side === 'away' && <GoalGlow key={glow.n} side="away" />}
            <span className="size-3 shrink-0 rounded-token bg-magnet-blue" />
            {away}
          </span>
        </p>
      </div>
      <p className="num mt-1 text-center text-base text-chalk-2" aria-hidden="true">
        {strings.replay.clockLabel}{' '}
        {reduced ? (
          <span data-testid="clock">{clock}</span>
        ) : (
          <>
            <RollingClock minute={minute} second={second} speed={speed} />
            <span data-testid="clock" className="sr-only">
              {clock}
            </span>
          </>
        )}
        {frame && (
          <span>
            {' '}
            ·{' '}
            {frame.xg
              ? strings.replay.xgLine(frame.xg.home, frame.xg.away)
              : strings.replay.xgUnavailable}
          </span>
        )}
      </p>
    </section>
  );
}
