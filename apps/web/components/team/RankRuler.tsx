'use client';

import { m } from 'motion/react';
import { ordinal } from '@scoutlens/shared';
import { dur, ease, spring } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/** Percent along the ruler of the left edge of a rank's cell (cells run 1 to `of`, left to right). */
const cellStart = (rank: number, of: number) => ((rank - 1) / of) * 100;

/**
 * A league position on a ruler of `of` chalk ticks, 1st on the left: a yellow magnet on the team's
 * rank and a chalk bracket over the range it would likely fall in. A wide bracket is the whole
 * message about noise, so it needs no footnote. The drawing is a picture of the text beside it,
 * which states the rank and the range, so it is hidden from assistive tech. Both grow into place
 * once, by transforms only; with reduced motion they are simply there.
 */
export function RankRuler({
  rank,
  lo,
  hi,
  of,
}: {
  rank: number;
  lo: number;
  hi: number;
  of: number;
}) {
  const reduced = useReducedMotion();
  const Wrap = reduced ? 'span' : m.span;
  const bracketStyle = {
    left: `${cellStart(lo, of)}%`,
    width: `${((hi - lo + 1) / of) * 100}%`,
    transformOrigin: `${(((rank - lo + 0.5) / (hi - lo + 1)) * 100).toFixed(2)}% 50%`,
  };
  return (
    <div aria-hidden="true" data-testid="rank-ruler" data-rank={rank} data-lo={lo} data-hi={hi}>
      <m.div
        className="relative h-7"
        initial="hidden"
        whileInView="shown"
        viewport={{ once: true, amount: 0.6 }}
      >
        {Array.from({ length: of }, (_, i) => (
          <span
            key={i}
            data-tick=""
            className="absolute bottom-2 h-2 w-px -translate-x-1/2 bg-line-strong"
            style={{ left: `${cellStart(i + 1, of) + 50 / of}%` }}
          />
        ))}
        <Wrap
          data-bracket=""
          className="absolute bottom-4 h-2 rounded-t-sm border-x-2 border-t-2 border-chalk"
          style={bracketStyle}
          {...(reduced
            ? {}
            : {
                'data-reveal': '',
                variants: { hidden: { scaleX: 0 }, shown: { scaleX: 1 } },
                transition: { duration: dur.slow, ease: ease.chalk, delay: dur.base },
              })}
        />
        {/* The outer span centres the magnet; the inner one is what moves. */}
        <span
          className="absolute bottom-1 size-4 -translate-x-1/2"
          style={{ left: `${cellStart(rank, of) + 50 / of}%` }}
        >
          <Wrap
            data-magnet=""
            className="block size-4 rounded-token bg-magnet-yellow shadow-magnet"
            {...(reduced
              ? {}
              : {
                  'data-reveal': '',
                  variants: {
                    hidden: { y: -12, scale: 1.2 },
                    shown: { y: 0, scale: 1 },
                  },
                  transition: spring.magnet,
                })}
          />
        </span>
      </m.div>
      <p className="flex justify-between text-sm text-chalk-2">
        <span>{ordinal(1)}</span>
        <span>{ordinal(of)}</span>
      </p>
    </div>
  );
}
