'use client';

import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Play is pressed below the line-ups, so the stage would open scrolled past its own scoreboard
 * and live pitch. Bring the top of the stage into view once, only when it starts above the screen.
 */
export function useScrollToStage() {
  const top = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0)
      el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    // Once, when the stage mounts.
  }, []);
  return top;
}
