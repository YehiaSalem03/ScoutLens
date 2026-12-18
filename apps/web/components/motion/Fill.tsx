'use client';

import { m } from 'motion/react';
import { cn } from '@/components/ui/cn';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * The coloured part of a bar. It is always `pct` percent wide, so the layout and the resting bar
 * never depend on the animation; with `animate` it grows from the left edge (a `scaleX` from 0,
 * which is a transform, not a layout change) the first time it scrolls into view. Printed and
 * reduced-motion pages show the finished bar (`data-reveal`, see globals.css).
 */
export function Fill({
  pct,
  animate = false,
  className,
}: {
  pct: number;
  animate?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const width = `${Math.max(0, Math.min(100, pct))}%`;
  if (!animate || reduced) return <span className={className} style={{ width }} />;
  return (
    <m.span
      data-reveal=""
      className={cn('origin-left', className)}
      style={{ width }}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, amount: 0.6 }}
      transition={{ duration: dur.slow, ease: ease.chalk }}
    />
  );
}
