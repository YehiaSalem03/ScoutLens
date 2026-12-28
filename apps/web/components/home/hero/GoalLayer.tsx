'use client';

/** The goals as real buttons, in a transparent `svg` laid over the picture. */
import type { RefObject } from 'react';
import { toSvg, type Orientation } from '@/components/pitch/coords';
import { shotRadius } from '@/components/pitch/ShotMap';
import { strings } from '@/lib/strings';
import type { HeroShot } from './hero-data';

export function GoalLayer({
  shots,
  orientation,
  viewBox,
  preserveAspectRatio,
  openIdx,
  hitRadius,
  goalRefs,
  onShow,
  onLeave,
  onPin,
  onKeyOpen,
}: {
  /** The shots landed so far, in order; only the goals get a button. */
  shots: readonly HeroShot[];
  orientation: Orientation;
  viewBox: string;
  preserveAspectRatio: string;
  openIdx: number | undefined;
  /** Half the size of a goal's hit target, larger for a coarse pointer. */
  hitRadius: number;
  goalRefs: RefObject<Map<number, SVGGElement>>;
  onShow: (i: number) => void;
  onLeave: () => void;
  onPin: (i: number) => void;
  onKeyOpen: (i: number) => void;
}) {
  return (
    <svg
      role="group"
      aria-label={strings.home.hero.goalsLayer}
      viewBox={viewBox}
      preserveAspectRatio={preserveAspectRatio}
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {shots.map((s, i) => {
        if (!s.card.isGoal) return null;
        const p = toSvg(s.x, s.y, orientation);
        const r = shotRadius(s.xg);
        return (
          <g
            key={`${orientation}-${s.id}`}
            ref={(el) => {
              if (el) goalRefs.current.set(i, el);
              else goalRefs.current.delete(i);
            }}
            role="button"
            tabIndex={0}
            aria-label={strings.home.hero.card.goalLabel(
              s.card.minute,
              s.card.xg,
              s.card.replayHref !== null,
            )}
            aria-expanded={openIdx === i}
            data-hero-mark=""
            data-testid="hero-goal"
            className="hero-goal pointer-events-auto"
            onPointerEnter={() => onShow(i)}
            onPointerLeave={onLeave}
            onFocus={() => onShow(i)}
            onBlur={onLeave}
            onClick={() => onPin(i)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              onKeyOpen(i);
            }}
          >
            <circle cx={p.x} cy={p.y} r={Math.max(r + 0.6, hitRadius)} fill="transparent" />
            <circle
              className="hero-goal-ring"
              cx={p.x}
              cy={p.y}
              r={r + 1.1}
              fill="none"
              stroke="var(--chalk)"
              strokeWidth={0.5}
            />
          </g>
        );
      })}
    </svg>
  );
}
