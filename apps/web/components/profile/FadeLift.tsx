'use client';

import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Fades and lifts 12px on load, for the profile header's name and role line. Unlike `Reveal` it
 * does not wait to scroll into view: the header is the first thing on the page. `data-reveal`
 * keeps it visible in print and with reduced motion.
 */
export function FadeLift({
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
    <m.div
      data-reveal=""
      className={className}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: dur.slow, ease: ease.out, delay }}
    >
      {children}
    </m.div>
  );
}
