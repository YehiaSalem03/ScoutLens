'use client';

import { m } from 'motion/react';
import { cn } from '@/components/ui/cn';
import { spring, STAGGER, STAGGER_CAP } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/** Soft status pills, as Badge draws them: the letter is the meaning, the colour only backs it. */
const TONE: Record<string, string> = {
  W: 'bg-success/12 text-success',
  D: 'bg-warn/12 text-warn',
  L: 'bg-danger/12 text-danger',
};

/**
 * A match result as a small chip with its letter (W, D or L). It flips in once when it scrolls
 * into view, one after another down a list, and is plain with reduced motion. It is a result
 * marker, not a player, so it is never a magnet. The letter is a picture of the result; the row's
 * own text says it in words.
 */
export function ResultChip({ result, index = 0 }: { result: string; index?: number }) {
  const reduced = useReducedMotion();
  const letter = result.trim().charAt(0).toUpperCase();
  const cls = cn(
    'num mr-2 inline-flex size-6 items-center justify-center rounded-token text-sm font-semibold',
    TONE[letter] ?? 'bg-slate-2 text-chalk-2',
  );
  if (reduced) {
    return (
      <span data-testid="result-chip" aria-hidden="true" className={cls}>
        {letter}
      </span>
    );
  }
  return (
    <m.span
      data-reveal=""
      data-testid="result-chip"
      aria-hidden="true"
      className={cls}
      style={{ transformPerspective: 240 }}
      initial={{ rotateY: 90, opacity: 0 }}
      whileInView={{ rotateY: 0, opacity: 1 }}
      viewport={{ once: true, amount: 0.6 }}
      transition={{ ...spring.soft, delay: Math.min(index, STAGGER_CAP) * STAGGER }}
    >
      {letter}
    </m.span>
  );
}
