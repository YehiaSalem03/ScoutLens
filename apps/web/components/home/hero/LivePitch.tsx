'use client';

import { useInView } from 'motion/react';
import { useRef } from 'react';
import { ChalkPath } from '@/components/motion/ChalkPath';
import { GlassLoupe } from '@/components/motion/GlassLoupe';
import type { Orientation } from '@/components/pitch/coords';
import { useFinePointer } from '@/lib/use-fine-pointer';
import { useMediaQuery } from '@/lib/use-media-query';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { GoalCard } from './GoalCard';
import { GoalLayer } from './GoalLayer';
import type { HeroData } from './hero-data';
import { HeroCounter } from './HeroCounter';
import { GoalPreview, PassMark, PulseRing, ShotMark } from './pitch-marks';
import { heroViewBox, pitchLinePaths } from './pitch-view';
import { useGoalCard } from './useGoalCard';
import { useIdlePulse } from './useIdlePulse';
import { useAfterSplash, usePlayback } from './usePlayback';

const WIDE = '(min-width: 768px)';

const FIT: Record<Orientation, string> = {
  horizontal: 'xMaxYMid meet',
  vertical: 'xMidYMid meet',
};

/**
 * The hero's live pitch: one player's season drawn from his own rows. Playback starts once the
 * opening splash is over and the browser is idle: the lines chalk in, the progressive passes
 * run as comets, then the shots drop in minute order, each goal with a yellow ring, while a
 * counter ticks up to the totals of the rows that are drawn. Everything then rests at its exact
 * coordinates. With reduced motion every mark is there at once and nothing moves.
 *
 * The base `svg` is the picture (`role="img"` with the summary). The goals are real buttons in a
 * second, transparent `svg` laid over it on the same viewBox, so nothing focusable sits inside
 * an image; hover, focus or tap on a goal opens its `GoalCard`.
 */
export function LivePitch({ hero, playerName }: { hero: HeroData; playerName: string }) {
  const reduced = useReducedMotion();
  const fine = useFinePointer();
  const wide = useMediaQuery(WIDE, true);
  const orientation: Orientation = wide ? 'horizontal' : 'vertical';
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(root);
  const started = useAfterSplash(reduced);
  const landed = usePlayback(hero.shots.length, hero.passes.length, started, reduced);
  const done = landed.shots === hero.shots.length && landed.passes === hero.passes.length;
  const goal = useGoalCard({ shots: hero.shots, orientation, reduced, root, svg });
  const pulse = useIdlePulse(hero.shots, done && inView && !reduced);

  const viewBox = heroViewBox(orientation);
  const { open } = goal;
  const openShot = open ? hero.shots[open.idx] : undefined;
  const pulsed = pulse ? hero.shots[pulse.idx] : undefined;

  return (
    <div ref={root} className="absolute inset-0">
      <svg
        ref={svg}
        role="img"
        aria-label={hero.label}
        viewBox={viewBox}
        preserveAspectRatio={FIT[orientation]}
        className="absolute inset-0 h-full w-full"
      >
        {started &&
          pitchLinePaths(orientation).map((d, i) => (
            <ChalkPath
              key={`${orientation}-${i}`}
              d={d}
              stroke="var(--chalk)"
              strokeWidth={0.4}
              strokeOpacity={0.85}
              delay={i * 0.04}
            />
          ))}
        <g id="marks">
          {hero.passes.slice(0, landed.passes).map((p) => (
            <PassMark
              key={`${orientation}-${p.id}`}
              pass={p}
              orientation={orientation}
              instant={reduced}
            />
          ))}
          {hero.shots.slice(0, landed.shots).map((s, i) => (
            <ShotMark
              key={`${orientation}-${s.id}`}
              shot={s}
              index={i}
              orientation={orientation}
              instant={reduced}
              onHover={goal.hover}
              onPin={goal.pin}
            />
          ))}
          {pulsed && pulse && <PulseRing key={pulse.n} shot={pulsed} orientation={orientation} />}
        </g>
        {goal.preview && hero.shots[goal.preview.idx] && (
          <GoalPreview
            key={goal.preview.n}
            shot={hero.shots[goal.preview.idx]!}
            orientation={orientation}
          />
        )}
        <GlassLoupe />
      </svg>

      <GoalLayer
        shots={hero.shots.slice(0, landed.shots)}
        orientation={orientation}
        viewBox={viewBox}
        preserveAspectRatio={FIT[orientation]}
        openIdx={goal.open?.idx}
        hitRadius={fine ? 2.4 : 4.7}
        goalRefs={goal.goalRefs}
        onShow={goal.show}
        onLeave={goal.later}
        onPin={goal.pin}
        onKeyOpen={goal.openFromKeyboard}
      />
      <HeroCounter shots={hero.shots} landed={landed.shots} playerName={playerName} />

      {open && openShot && (
        <GoalCard
          ref={goal.card}
          card={openShot.card}
          previewed={goal.previewed.includes(open.idx)}
          onWatch={() => goal.watch(open.idx)}
          style={{
            left: goal.pos?.left ?? 0,
            top: goal.pos?.top ?? 0,
            visibility: goal.pos ? 'visible' : 'hidden',
          }}
          onPointerEnter={goal.keep}
          onPointerLeave={goal.later}
          onFocus={goal.keep}
          onBlur={goal.later}
        />
      )}
    </div>
  );
}
