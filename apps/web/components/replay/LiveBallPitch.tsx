'use client';

import { m } from 'motion/react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { PITCH_LENGTH, PITCH_WIDTH } from '@/components/pitch/coords';
import { Pitch, usePitch } from '@/components/pitch/Pitch';
import { shotRadius } from '@/components/pitch/ShotMap';
import type { ReplayFrame } from '@/lib/api';
import { ease } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import {
  ballMove,
  ballTravelMs,
  formatClock,
  isGoalFrame,
  recentMoves,
  type BallMove,
  type Side,
} from './replay-model';
import type { ReplaySpeed } from './replay-speed';

const R = strings.replay.live;

const SIDE_COLOR: Record<Side, string> = { home: 'var(--magnet-red)', away: 'var(--magnet-blue)' };
/** How long a goal's flash and shake stay mounted (the longest of them is 0.6 s). */
const GOAL_FX_MS = 1200;
const BALL_RADIUS = 1.2;
const GOAL_HALF_WIDTH = 4;

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
const tabVisible = () => document.visibilityState !== 'hidden';

/** False while the tab is hidden: nothing should be animating where nobody can see it. */
function useTabVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, tabVisible, () => true);
}

/** True while the element is on screen. Without IntersectionObserver (old browsers, tests) it stays false: the final state is drawn. */
function useOnScreen(ref: RefObject<Element | null>): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (last) setOn(last.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return on;
}

function Shots({ frames }: { frames: readonly ReplayFrame[] }) {
  const { project } = usePitch();
  const shots = useMemo(
    () =>
      frames.filter(
        (f) => f.event.type === 'Shot' && f.period <= 4 && f.event.x !== null && f.event.y !== null,
      ),
    [frames],
  );
  return (
    <g data-testid="live-shots">
      {shots.map((f) => {
        const p = project(f.event.x ?? 0, f.event.y ?? 0);
        const r = shotRadius(f.event.xg);
        const color = SIDE_COLOR[f.event.side];
        return (
          <g key={f.idx} data-testid="live-shot">
            <circle cx={p.x} cy={p.y} r={r} fill={color} fillOpacity={0.55} />
            <circle
              cx={p.x}
              cy={p.y}
              r={r}
              fill="none"
              stroke={isGoalFrame(f) ? 'var(--handle)' : color}
              strokeWidth={isGoalFrame(f) ? 0.8 : 0.3}
            />
          </g>
        );
      })}
    </g>
  );
}

function Trails({
  frames,
  animate,
  travelMs,
}: {
  frames: readonly ReplayFrame[];
  animate: boolean;
  travelMs: number;
}) {
  const { project } = usePitch();
  const moves = useMemo(() => recentMoves(frames), [frames]);
  return (
    <g aria-hidden="true">
      {moves.map((mv) => {
        const a = project(mv.from.x, mv.from.y);
        const b = project(mv.to.x, mv.to.y);
        const common = {
          stroke: SIDE_COLOR[mv.side],
          strokeWidth: mv.kind === 'shot' ? 0.7 : 0.45,
          strokeLinecap: 'round' as const,
          strokeDasharray: mv.kind === 'shot' ? '1.6 1.2' : undefined,
          opacity: Math.max(0.12, 0.6 - mv.age * 0.07),
        };
        const d = `M${a.x} ${a.y}L${b.x} ${b.y}`;
        // Only the newest line draws itself, in step with the ball; the older ones are already there.
        return animate && mv.age === 0 ? (
          <m.path
            key={mv.idx}
            d={d}
            fill="none"
            {...common}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: travelMs / 1000, ease: ease.out }}
          />
        ) : (
          <path key={mv.idx} d={d} fill="none" {...common} />
        );
      })}
    </g>
  );
}

function Ball({
  move,
  idx,
  animate,
  travelMs,
}: {
  move: BallMove | null;
  idx: number;
  animate: boolean;
  travelMs: number;
}) {
  const { project } = usePitch();
  if (move === null) return null;
  const from = project(move.from.x, move.from.y);
  const to = project(move.to.x, move.to.y);
  // At rest the ball is where the event happened; while travelling it ends on the far end of the move.
  const rest = animate ? to : from;
  return (
    <m.g
      key={animate ? `ball-${idx}` : 'ball'}
      data-testid="live-ball"
      data-x={rest.x}
      data-y={rest.y}
      aria-hidden="true"
      initial={{ x: from.x, y: from.y }}
      animate={{ x: rest.x, y: rest.y }}
      transition={
        animate && move.kind !== 'still'
          ? { duration: travelMs / 1000, ease: ease.out }
          : { duration: 0 }
      }
    >
      <circle r={BALL_RADIUS * 2.2} fill="#fff" fillOpacity={0.3} />
      <circle r={BALL_RADIUS} fill="#fff" stroke="var(--chalk)" strokeWidth={0.25} />
    </m.g>
  );
}

/** A goal's moment: the goal mouth shakes and a gold wash crosses the pitch toward it. Under 1.2 s, never blocks reading. */
function GoalMoment({ side }: { side: Side }) {
  const { project } = usePitch();
  const gradient = useId();
  const attacksRight = side === 'home';
  const mouthX = attacksRight ? PITCH_LENGTH : -2;
  const a = project(mouthX, PITCH_WIDTH / 2 - GOAL_HALF_WIDTH);
  const b = project(mouthX + 2, PITCH_WIDTH / 2 + GOAL_HALF_WIDTH);
  const band = PITCH_LENGTH / 3;
  return (
    <g aria-hidden="true" pointerEvents="none" data-testid="goal-moment">
      <defs>
        {/* Strongest at the leading edge, the one pointing at the goal. */}
        <linearGradient
          id={gradient}
          x1={attacksRight ? 0 : 1}
          x2={attacksRight ? 1 : 0}
          y1="0"
          y2="0"
        >
          <stop offset="0" stopColor="var(--handle)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--handle)" stopOpacity="1" />
        </linearGradient>
      </defs>
      <m.g
        initial={{ x: attacksRight ? -band : PITCH_LENGTH, opacity: 0 }}
        animate={{ x: attacksRight ? PITCH_LENGTH : -band, opacity: [0, 0.35, 0] }}
        transition={{ duration: 0.6, ease: ease.out }}
      >
        <rect x={0} y={0} width={band} height={PITCH_WIDTH} fill={`url(#${gradient})`} />
      </m.g>
      <m.g
        initial={{ opacity: 0 }}
        animate={{ x: [0, -0.6, 0.6, -0.4, 0.4, 0], opacity: [0, 1, 1, 1, 1, 0] }}
        transition={{ duration: 0.4 }}
      >
        <rect
          x={Math.min(a.x, b.x)}
          y={Math.min(a.y, b.y)}
          width={Math.abs(b.x - a.x)}
          height={Math.abs(b.y - a.y)}
          fill="none"
          stroke="var(--handle)"
          strokeWidth={0.7}
        />
      </m.g>
    </g>
  );
}

/**
 * The live pitch: the ball travels each event's journey over a full pitch, chalk trails fade
 * behind it, and every shot so far stays where it was taken. It reads the frames the replay
 * already has (no second stream).
 *
 * The ball moves only while the pitch is on screen, the tab is visible and the visitor has not
 * asked for reduced motion; otherwise the ball sits at the newest event's location, no trail
 * draws and nothing flashes, and the marks still update. At 20x there are no trails: events
 * arrive faster than a line could be read. The picture is not a live region (the status line
 * carries state changes); its label names the newest event.
 */
export function LiveBallPitch({
  frames,
  speed,
  teamNames,
}: {
  frames: readonly ReplayFrame[];
  speed: ReplaySpeed;
  teamNames: Record<Side, string>;
}) {
  const reduced = useReducedMotion();
  const visible = useTabVisible();
  const root = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(root);
  const animate = !reduced && visible && onScreen;
  const travelMs = ballTravelMs(speed);

  const newest = frames.at(-1) ?? null;
  // The ball follows the newest event that has a place on the pitch (a substitution leaves it where it was).
  const placed = useMemo(() => {
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i];
      const move = f ? ballMove(f) : null;
      if (f && move) return { idx: f.idx, move };
    }
    return null;
  }, [frames]);

  // The newest goal in view. It is looked up in the whole list, not just the last frame: at 20x the
  // goal can be a few frames back by the time the screen catches up.
  const latestGoal = useMemo(() => {
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i];
      if (f && isGoalFrame(f)) return f;
    }
    return null;
  }, [frames]);
  const seenGoal = useRef<number>(latestGoal?.idx ?? -1);
  const [moment, setMoment] = useState<{ idx: number; side: Side } | null>(null);
  useEffect(() => {
    if (latestGoal === null || latestGoal.idx <= seenGoal.current) return;
    seenGoal.current = latestGoal.idx;
    if (!animate) return;
    setMoment({ idx: latestGoal.idx, side: latestGoal.event.side });
    const timer = setTimeout(() => setMoment(null), GOAL_FX_MS);
    return () => clearTimeout(timer);
  }, [latestGoal, animate]);

  const label = newest
    ? R.label(
        formatClock(newest.minute, newest.second),
        newest.event.type,
        newest.event.player_name,
        teamNames[newest.event.side],
      )
    : R.labelEmpty;

  return (
    <figure ref={root} className="space-y-2" data-testid="live-pitch">
      <Pitch label={label} className="max-w-3xl">
        <Shots frames={frames} />
        {speed < 20 && <Trails frames={frames} animate={animate} travelMs={travelMs} />}
        <Ball
          move={placed?.move ?? null}
          idx={placed?.idx ?? 0}
          animate={animate}
          travelMs={travelMs}
        />
        {moment && animate && <GoalMoment key={moment.idx} side={moment.side} />}
      </Pitch>
      <figcaption className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-chalk-2">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-token bg-magnet-red" />
          {teamNames.home}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-token bg-magnet-blue" />
          {teamNames.away}
        </span>
        <span>{R.legend}</span>
      </figcaption>
    </figure>
  );
}
