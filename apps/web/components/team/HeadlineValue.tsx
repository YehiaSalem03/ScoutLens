'use client';

import { m, useInView } from 'motion/react';
import { useRef } from 'react';
import { Ticker } from '@/components/motion/Ticker';
import { dur } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { signed } from './read';

// The same text as `signed(n)`: an explicit sign, one decimal, never "-0.0".
const headline = (n: number) => signed(n);

/**
 * The points-versus-expected figure, rolling up to its real value like a scoreboard. The text the
 * server renders (and screen readers and tests read) is `signed(value)`, the final value. The
 * formatter lives here because a function cannot be passed from the server to the client `Ticker`.
 */
export function HeadlineValue({ value }: { value: number }) {
  return (
    <Ticker
      value={value}
      format={headline}
      options={{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' }}
    />
  );
}

/**
 * A single yellow ring that pulses once around the headline block after the number has landed.
 * Decorative and invisible at rest; not rendered at all with reduced motion.
 */
export function HeadlineRing() {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref, { once: true, amount: 0.6 });
  if (reduced) return null;
  return (
    <m.span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute -inset-1 rounded-board border-2 border-[var(--handle)]"
      initial={{ opacity: 0, scale: 1 }}
      animate={inView ? { opacity: [0, 0.7, 0], scale: [1, 1, 1.05] } : undefined}
      transition={{ duration: dur.slow * 1.5, delay: dur.count, times: [0, 0.4, 1] }}
    />
  );
}
