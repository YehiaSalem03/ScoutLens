'use client';

import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Fades and lifts its children 12px as they scroll into view, once. Every page section uses it.
 * `data-reveal` lets globals.css force the resting state for print and for reduced motion, so
 * server-rendered content is never stuck invisible.
 */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <m.div
      data-reveal=""
      className={className}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={reduced ? { duration: 0 } : { duration: dur.slow, ease: ease.out, delay }}
    >
      {children}
    </m.div>
  );
}
