'use client';

/** The marks drawn on the live pitch: passes, shots, the ring of a goal and its preview. */
import { m } from 'motion/react';
import { memo } from 'react';
import { toSvg, type Orientation } from '@/components/pitch/coords';
import type { PassPoint } from '@/components/pitch/parse';
import { shotRadius } from '@/components/pitch/ShotMap';
import { dur, ease, spring } from '@/lib/motion';
import type { HeroShot } from './hero-data';
import { goalMouth } from './pitch-view';

export const PREVIEW_MS = 1000;
const GOAL_COLOR = 'var(--magnet-yellow)';

const markStyle = { transformBox: 'fill-box', transformOrigin: 'center' } as const;

export const PassMark = memo(function PassMark({
  pass,
  orientation,
  instant,
}: {
  pass: PassPoint;
  orientation: Orientation;
  instant: boolean;
}) {
  const a = toSvg(pass.x, pass.y, orientation);
  const b = toSvg(pass.endX, pass.endY, orientation);
  return (
    <g>
      <m.path
        d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
        fill="none"
        stroke="var(--chalk-2)"
        strokeWidth={0.35}
        strokeLinecap="round"
        strokeOpacity={0.55}
        initial={instant ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.5, ease: ease.out }}
      />
      <m.circle
        cx={b.x}
        cy={b.y}
        r={0.6}
        fill="var(--chalk)"
        initial={instant ? false : { opacity: 0 }}
        animate={{ opacity: instant ? 0.5 : [0, 1, 0.5] }}
        transition={{ duration: 0.7, times: [0, 0.65, 1] }}
      />
    </g>
  );
});

export const ShotMark = memo(function ShotMark({
  shot,
  index,
  orientation,
  instant,
  onHover,
  onPin,
}: {
  shot: HeroShot;
  index: number;
  orientation: Orientation;
  instant: boolean;
  onHover: (i: number | null) => void;
  onPin: (i: number) => void;
}) {
  const p = toSvg(shot.x, shot.y, orientation);
  const goal = shot.card.isGoal;
  const r = shotRadius(shot.xg);
  return (
    <g>
      <m.circle
        cx={p.x}
        cy={p.y}
        r={r}
        fill={goal ? GOAL_COLOR : 'var(--magnet-red)'}
        stroke={goal ? 'var(--chalk)' : 'none'}
        strokeWidth={0.3}
        style={markStyle}
        initial={instant ? false : { opacity: 0, y: -5, scale: 1.3 }}
        animate={{ opacity: goal ? 1 : 0.7, y: 0, scale: 1 }}
        transition={spring.magnet}
        // Goals take their pointer events from the focusable layer above; other shots are hover-only.
        {...(goal
          ? {}
          : {
              'data-hero-mark': '',
              onPointerEnter: () => onHover(index),
              onPointerLeave: () => onHover(null),
              onClick: () => onPin(index),
            })}
      />
      {goal && !instant && (
        <m.circle
          aria-hidden="true"
          cx={p.x}
          cy={p.y}
          r={r + 0.3}
          fill="none"
          stroke={GOAL_COLOR}
          strokeWidth={0.5}
          style={markStyle}
          initial={{ opacity: 0.9, scale: 1 }}
          animate={{ opacity: 0, scale: 1.8 }}
          transition={{ duration: dur.hero, ease: ease.out, delay: 0.15 }}
        />
      )}
    </g>
  );
});

/** The one-second preview of a goal: the ball runs from the shot into the net, the net shakes, a yellow flash. */
export function GoalPreview({ shot, orientation }: { shot: HeroShot; orientation: Orientation }) {
  const a = toSvg(shot.x, shot.y, orientation);
  const { centre, net } = goalMouth(orientation);
  const shake =
    orientation === 'horizontal' ? { x: [0, 0, 1, -0.8, 0] } : { y: [0, 0, -1, 0.8, 0] };
  return (
    <g aria-hidden="true" pointerEvents="none">
      <m.circle
        cx={a.x}
        cy={a.y}
        r={0.9}
        fill="var(--chalk)"
        initial={{ x: 0, y: 0, opacity: 1 }}
        animate={{ x: centre.x - a.x, y: centre.y - a.y, opacity: [1, 1, 0] }}
        transition={{ duration: 0.65, ease: ease.out, times: [0, 0.85, 1] }}
      />
      <m.rect
        {...net}
        fill={GOAL_COLOR}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0, 0.9, 0.4, 0], ...shake }}
        transition={{ duration: PREVIEW_MS / 1000, times: [0, 0.55, 0.65, 0.8, 1] }}
      />
      <m.circle
        cx={centre.x}
        cy={centre.y}
        r={3}
        fill={GOAL_COLOR}
        style={markStyle}
        initial={{ opacity: 0, scale: 0.4 }}
        animate={{ opacity: [0, 0, 0.7, 0], scale: [0.4, 0.4, 1.6, 2.2] }}
        transition={{ duration: PREVIEW_MS / 1000, times: [0, 0.55, 0.7, 1] }}
      />
    </g>
  );
}

/** The ring that spreads from a goal when the idle loop picks it. */
export function PulseRing({ shot, orientation }: { shot: HeroShot; orientation: Orientation }) {
  const at = toSvg(shot.x, shot.y, orientation);
  return (
    <m.circle
      aria-hidden="true"
      cx={at.x}
      cy={at.y}
      r={shotRadius(shot.xg) + 0.3}
      fill="none"
      stroke={GOAL_COLOR}
      strokeWidth={0.5}
      style={markStyle}
      initial={{ opacity: 0.9, scale: 1 }}
      animate={{ opacity: 0, scale: 1.8 }}
      transition={{ duration: dur.hero, ease: ease.out }}
    />
  );
}
