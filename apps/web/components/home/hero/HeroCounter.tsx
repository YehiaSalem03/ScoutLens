'use client';

/** The running totals of the marks landed so far. */
import NumberFlow from '@number-flow/react';
import { useMemo } from 'react';
import { strings } from '@/lib/strings';
import type { HeroShot } from './hero-data';

export function HeroCounter({
  shots,
  landed,
  playerName,
}: {
  shots: readonly HeroShot[];
  /** How many of the shots have landed. */
  landed: number;
  playerName: string;
}) {
  // Running sums over the rows already landed, in the order the totals are summed.
  const running = useMemo(() => {
    const goals: number[] = [0];
    const npxg: number[] = [0];
    for (const s of shots) {
      goals.push((goals.at(-1) ?? 0) + (s.card.isGoal ? 1 : 0));
      npxg.push((npxg.at(-1) ?? 0) + (s.xg ?? 0));
    }
    return { goals, npxg };
  }, [shots]);
  const C = strings.home.hero;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-3 left-3 space-y-0.5 rounded-ctl bg-slate/80 px-3 py-2 md:bottom-auto md:left-auto md:right-6 md:top-6 md:text-right"
    >
      <p className="text-sm text-chalk-2">{C.caption(playerName)}</p>
      <p className="num text-base">
        <span className="text-chalk-2">{C.counter.goals} </span>
        <NumberFlow
          aria-label={String(running.goals[landed] ?? 0)}
          value={running.goals[landed] ?? 0}
          locales="en-US"
          className="font-semibold"
        />
        <span className="text-chalk-2"> · {C.counter.npxg} </span>
        <NumberFlow
          aria-label={(running.npxg[landed] ?? 0).toFixed(1)}
          value={running.npxg[landed] ?? 0}
          locales="en-US"
          format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
          className="font-semibold"
        />
      </p>
    </div>
  );
}
