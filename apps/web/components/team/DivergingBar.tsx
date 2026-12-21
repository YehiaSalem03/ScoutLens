'use client';

import { m } from 'motion/react';
import { cn } from '@/components/ui/cn';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Points above or below expectation as a bar that grows from a neutral midpoint: right (blue) for
 * above, left (red) for below. `max` is the largest absolute value in the table, so every bar in
 * it shares one scale. Decorative: the signed figure printed beside it carries the value. The bar
 * is always its resting width; it grows out from the centre line (a scaleX, not a layout change)
 * the first time it scrolls into view, and not at all with reduced motion.
 */
export function DivergingBar({ value, max }: { value: number; max: number }) {
  const reduced = useReducedMotion();
  const share = max > 0 ? Math.min(50, (Math.abs(value) / max) * 50) : 0;
  const above = value > 0;
  const bar = cn(
    'absolute inset-y-0',
    above ? 'left-1/2 rounded-r-token bg-chart-2' : 'right-1/2 rounded-l-token bg-chart-1',
  );
  return (
    <span
      aria-hidden="true"
      className="relative block h-3 w-full min-w-20 rounded-token bg-slate-2"
    >
      <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
      {share > 0 &&
        (reduced ? (
          <span className={bar} style={{ width: `${share}%` }} />
        ) : (
          <m.span
            data-reveal=""
            className={cn(bar, above ? 'origin-left' : 'origin-right')}
            style={{ width: `${share}%` }}
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: dur.slow, ease: ease.chalk }}
          />
        ))}
    </span>
  );
}
