/**
 * Brings the reveal in after hydration, as its own chunk, and only where the board is pinned:
 * not with reduced motion, on a very short screen or when the motion features failed to load.
 * Without it the server's finished board is the page.
 */
'use client';

import { useEffect, useRef } from 'react';
import type { RevealData } from './reveal-timeline';

/** Must match the media query that pins the board in app/globals.css. */
export const PINNED_QUERY = '(prefers-reduced-motion: no-preference) and (min-height: 600px)';
/** Tailwind's `md`: cards beside the board, and the flat drawing. */
export const WIDE_QUERY = '(min-width: 48rem)';

export function RevealLoader({ data }: { data: RevealData }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const stage = ref.current?.closest<HTMLElement>('[data-part="stage"]');
    if (!stage || !window.matchMedia?.(PINNED_QUERY).matches) return;
    if (!stage.animate || document.documentElement.classList.contains('no-motion')) return;
    let gone = false;
    let stop: (() => void) | undefined;
    // A chunk that fails to load leaves the finished board, which is complete on its own.
    void import('./reveal').then(
      (m) => {
        if (!gone) stop = m.startReveal(stage, data);
      },
      () => {},
    );
    return () => {
      gone = true;
      stop?.();
    };
  }, [data]);
  return <span ref={ref} hidden />;
}
