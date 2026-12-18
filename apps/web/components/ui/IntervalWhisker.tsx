'use client';

import { m } from 'motion/react';
import { dur, ease } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/** The 80% range of a percentile, in percentile points. */
export interface PercentileInterval {
  lo: number;
  hi: number;
}

const clampPct = (n: number): number => Math.max(0, Math.min(100, n));

/**
 * The range as a 2px line with a cap at each end, in the text colour with a board-coloured ring so it
 * stays visible over both the blue fill and the track in either theme. Decorative: the same range is
 * in the meter's value text.
 */
export function IntervalWhisker({
  lo,
  hi,
  slide = false,
}: PercentileInterval & { slide?: boolean }) {
  const a = clampPct(lo);
  const b = clampPct(hi);
  const reduced = useReducedMotion();
  // With `slide` the whole range grows out of its own left edge the first time it is on screen
  // (a scaleX, so a transform); at rest it is exactly where it always was.
  const Wrap = slide && !reduced ? m.span : 'span';
  const motionProps =
    slide && !reduced
      ? {
          'data-reveal': '',
          style: { transformOrigin: `${a}% 50%` },
          initial: { scaleX: 0, opacity: 0 },
          whileInView: { scaleX: 1, opacity: 1 },
          viewport: { once: true, amount: 0.6 },
          transition: { duration: dur.slow, ease: ease.chalk, delay: dur.fast },
        }
      : {};
  return (
    <Wrap aria-hidden="true" data-interval="" className="absolute inset-0" {...motionProps}>
      <span
        className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-chalk ring-1 ring-board"
        style={{ left: `${a}%`, width: `${Math.max(0, b - a)}%` }}
      />
      {[a, b].map((x, i) => (
        <span
          key={i}
          className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-chalk ring-1 ring-board"
          style={{ left: `${x}%` }}
        />
      ))}
    </Wrap>
  );
}
