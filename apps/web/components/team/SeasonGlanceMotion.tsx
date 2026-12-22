'use client';

import NumberFlow from '@number-flow/react';
import { m, useInView } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dur, ease, STAGGER } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * One tile of the season strip, sliding up in turn once scrolled into view. It is the tile itself,
 * not a wrapper round it, so the `dl > div > dt, dd` structure stays valid.
 */
export function GlanceTile({
  index,
  className,
  children,
}: {
  index: number;
  className: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <m.div
      data-reveal=""
      className={className}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={
        reduced ? { duration: 0 } : { duration: dur.base, ease: ease.out, delay: index * STAGGER }
      }
    >
      {children}
    </m.div>
  );
}

/** One number of a figure and the fixed text around it, such as the `-` of a record. */
export type FigurePart = { value: number; prefix?: string; suffix?: string; decimals?: number };

const TIMING = { duration: dur.count * 1000, easing: `cubic-bezier(${ease.chalk.join(', ')})` };

/**
 * A figure whose numbers roll up from 0 once on screen. `text` is what the server renders and what
 * the parts must add up to. While the rolling copy is painted (hidden from screen readers, its
 * digits in shadow DOM) `text` stays in the document, so it still reads as before.
 */
export function RollingFigure({ text, parts }: { text: string; parts: readonly FigurePart[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const rolling = useInView(ref, { once: true, amount: 0.6 }) && !reduced;
  // The digits mount at 0 and are given the real number a frame later, which is what rolls them.
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!rolling) return;
    const id = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(id);
  }, [rolling]);

  return (
    <span ref={ref}>
      {rolling ? (
        <>
          <span className="sr-only">{text}</span>
          <span aria-hidden="true" data-testid="glance-roll" className="sl-roll">
            {parts.map((p, i) => (
              <NumberFlow
                key={i}
                value={started ? p.value : 0}
                prefix={p.prefix}
                suffix={p.suffix}
                locales="en-US"
                format={{
                  minimumFractionDigits: p.decimals ?? 0,
                  maximumFractionDigits: p.decimals ?? 0,
                  useGrouping: false,
                }}
                transformTiming={TIMING}
                spinTiming={TIMING}
                opacityTiming={{ duration: 400, easing: 'ease-out' }}
              />
            ))}
          </span>
        </>
      ) : (
        text
      )}
    </span>
  );
}
