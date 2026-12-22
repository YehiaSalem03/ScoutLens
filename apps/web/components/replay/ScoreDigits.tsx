'use client';

import NumberFlow from '@number-flow/react';
import type { ReactNode } from 'react';
import { ease } from '@/lib/motion';

/** Milliseconds one digit takes to roll: unhurried at 1x, never faster than 120 ms at 20x. */
export function rollMs(speed: number): number {
  if (speed <= 1) return 400;
  if (speed <= 5) return 200;
  return 120;
}

const EASING = `cubic-bezier(${ease.chalk.join(', ')})`;
const TWO_DIGITS = { minimumIntegerDigits: 2 } as const;

/** One rolling number. Always drawn inside an aria-hidden parent: the plain text lives elsewhere. */
function Roll({ value, speed, twoDigits }: { value: number; speed: number; twoDigits?: boolean }) {
  const ms = rollMs(speed);
  return (
    <NumberFlow
      value={value}
      format={twoDigits ? TWO_DIGITS : undefined}
      locales="en-US"
      transformTiming={{ duration: ms, easing: EASING }}
      spinTiming={{ duration: ms, easing: EASING }}
      opacityTiming={{ duration: Math.max(120, ms / 2), easing: 'ease-out' }}
    />
  );
}

/** The two score digits, rolling when a goal goes in. Decorative; the plain scoreline sits beside it. */
export function RollingScore({
  home,
  away,
  speed,
  homeGlow,
  awayGlow,
}: {
  home: number;
  away: number;
  speed: number;
  homeGlow?: ReactNode;
  awayGlow?: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid="score-digits"
      className="inline-flex items-baseline gap-2"
    >
      <span className="relative">
        {homeGlow}
        <Roll value={home} speed={speed} />
      </span>
      <span>-</span>
      <span className="relative">
        {awayGlow}
        <Roll value={away} speed={speed} />
      </span>
    </span>
  );
}

/** The match clock as m:ss with rolling digits. Decorative; the plain clock sits beside it. */
export function RollingClock({
  minute,
  second,
  speed,
}: {
  minute: number;
  second: number;
  speed: number;
}) {
  return (
    <span aria-hidden="true" data-testid="clock-digits" className="inline-flex items-baseline">
      <Roll value={minute} speed={speed} />
      <span>:</span>
      <Roll value={second} speed={speed} twoDigits />
    </span>
  );
}
