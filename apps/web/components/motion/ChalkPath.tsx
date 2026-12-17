'use client';

import { m } from 'motion/react';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/** A straight line as a path string, so lines and curves draw the same way. */
export function linePath(x1: number, y1: number, x2: number, y2: number): string {
  return `M${x1} ${y1}L${x2} ${y2}`;
}

interface PathStyle {
  className?: string;
  stroke?: string;
  strokeWidth?: number | string;
  strokeOpacity?: number | string;
  opacity?: number | string;
}

/**
 * An SVG path that draws itself as if chalked on, from nothing to its full length. For pitch
 * lines, pass lines, radar outlines and the xG step line. It ends on exactly the path it was
 * given. `inView` waits until it scrolls into view instead of drawing on mount.
 */
export function ChalkPath({
  d,
  delay = 0,
  duration = dur.hero,
  inView = false,
  ...rest
}: PathStyle & { d: string; delay?: number; duration?: number; inView?: boolean }) {
  const reduced = useReducedMotion();
  const transition = reduced ? { duration: 0 } : { duration, delay, ease: ease.chalk };
  return (
    <m.path
      data-chalk=""
      fill="none"
      strokeLinecap="round"
      {...rest}
      d={d}
      initial={reduced ? false : { pathLength: 0 }}
      {...(inView
        ? { whileInView: { pathLength: 1 }, viewport: { once: true, amount: 0.3 } }
        : { animate: { pathLength: 1 } })}
      transition={transition}
    />
  );
}
