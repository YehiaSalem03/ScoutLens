'use client';

import { m } from 'motion/react';
import { dur, ease } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { TermInfo } from '@/components/ui/TermHint';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const GROW = { duration: dur.hero, ease: ease.out } as const;
const IN_VIEW = { once: true, amount: 0.6 } as const;

/**
 * The league story drawn once: the points a team won against the points its chances were worth,
 * on one scale from zero. The labelled figure is the accessible version; the bars are the picture.
 * Both bars grow from the left when they scroll into view and end on their exact widths; the gap
 * between them is then bracketed in yellow. With reduced motion everything is drawn at once.
 */
export function StoryBars({ team, pts, xpts }: { team: string; pts: number; xpts: number }) {
  const S = strings.home.story;
  const reduced = useReducedMotion();
  const max = Math.max(pts, xpts, 1);
  const wonEnd = (pts / max) * 100;
  const worthEnd = (xpts / max) * 100;
  const grow = (delay: number) => ({
    initial: reduced ? false : { scaleX: 0 },
    whileInView: { scaleX: 1 },
    viewport: IN_VIEW,
    transition: reduced ? { duration: 0 } : { ...GROW, delay },
  });
  return (
    <div className="space-y-2">
      <div role="img" aria-label={S.figureLabel(team, pts, xpts)} className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-base text-chalk-2">{S.won}</span>
          <span className="h-3 min-w-0 flex-1 rounded-token bg-slate-2">
            <m.span
              className="block h-3 rounded-token bg-magnet-red"
              {...grow(0)}
              style={{ width: `${wonEnd}%`, transformOrigin: 'left center' }}
            />
          </span>
          <span className="num w-12 shrink-0 text-end text-lg font-semibold">{pts}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-base text-chalk-2">{S.worth}</span>
          <span className="h-3 min-w-0 flex-1 rounded-token bg-slate-2">
            <m.span
              className="block h-3 rounded-token bg-magnet-blue"
              {...grow(0.1)}
              style={{ width: `${worthEnd}%`, transformOrigin: 'left center' }}
            />
          </span>
          <span className="num w-12 shrink-0 text-end text-lg font-semibold">
            {xpts.toFixed(1)}
          </span>
        </div>
        {wonEnd !== worthEnd && (
          <div className="flex gap-3" aria-hidden="true">
            <span className="w-36 shrink-0" />
            <svg
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              className="h-3 min-w-0 flex-1 overflow-visible"
            >
              <m.path
                d={`M${Math.min(wonEnd, worthEnd)} 0V8H${Math.max(wonEnd, worthEnd)}V0`}
                fill="none"
                stroke="var(--magnet-yellow)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                initial={reduced ? false : { pathLength: 0 }}
                whileInView={{ pathLength: 1 }}
                viewport={IN_VIEW}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: dur.slow, ease: ease.out, delay: 0.1 + dur.hero }
                }
              />
            </svg>
            <span className="w-12 shrink-0" />
          </div>
        )}
      </div>
      <p className="flex items-center text-sm text-chalk-2">
        {S.xptsNote}
        <TermInfo term="xpts" />
      </p>
    </div>
  );
}
