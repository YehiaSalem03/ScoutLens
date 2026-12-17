'use client';

import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { dur, spring } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Drops a magnet onto the board: it falls in from above, a touch large, and snaps to its place
 * on `spring.magnet`, with a faint ring spreading from where it lands. Wrap a `MagnetToken` (or
 * anything round). It starts when it scrolls into view and rests at its exact place.
 */
export function MagnetDrop({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <m.span
      data-reveal=""
      className={cn('relative inline-flex', className)}
      initial={reduced ? false : { y: -24, scale: 1.15, opacity: 0 }}
      whileInView={{ y: 0, scale: 1, opacity: 1 }}
      viewport={{ once: true, amount: 0.5 }}
      transition={reduced ? { duration: 0 } : { ...spring.magnet, delay }}
    >
      {children}
      {reduced ? null : (
        <m.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-token border-2 border-chalk-2"
          initial={{ opacity: 0, scale: 1 }}
          whileInView={{ opacity: [0, 0.45, 0], scale: [1, 1, 1.6] }}
          viewport={{ once: true, amount: 0.5 }}
          transition={{ duration: dur.slow, delay: delay + 0.12, times: [0, 0.01, 1] }}
        />
      )}
    </m.span>
  );
}
