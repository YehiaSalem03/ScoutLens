/**
 * The reveal as data: which drawn element does what, and when. Times are milliseconds and follow
 * the timeline in the design (stillness, halfway line and date, floodlights and hit line, one
 * crossing every 0.8 s in landing order, closing sentence).
 *
 * Design position: pure, so it is tested without a browser. Every track ends on the finished
 * markup, so cancelling leaves the server's drawing. A drop's and the reveal's first frame match
 * what came before them, so nothing flashes when one takes over. Each element gets one track per
 * phase, because a later animation replaces an earlier one, its backwards fill included.
 */
import type { CaseStudy } from '@/lib/api';
import type { Orientation } from '@/components/pitch/coords';
import { dur, ease, spring, springEasing } from '@/lib/motion';
import { seasonBoard } from './geometry';
import { landingOrder } from './story';

export type Part =
  | 'magnet'
  | 'solid'
  | 'shadow'
  | 'ring'
  | 'name'
  | 'stamp'
  | 'trail'
  | 'start-ring'
  | 'start-name'
  | 'cut'
  | 'cut-label'
  | 'cover'
  | 'sweep'
  | 'dim'
  | 'hit-line'
  | 'hit-label'
  | 'halfway'
  | 'halfway-dash'
  | 'date'
  | 'closing'
  | 'replay';

/** Parts drawn once in the page; the others are in each of the two drawings. */
export const PAGE_PARTS: readonly Part[] = ['date', 'closing', 'replay'];

export interface Step {
  part: Part;
  player?: string;
  keyframes: Keyframe[];
  delay: number;
  duration: number;
  easing: string;
}

export interface Mover {
  key: string;
  hit: boolean;
  /** From the finished place back to the starting place, in the drawing's units. */
  dx: number;
  dy: number;
  /** A hit is drawn smaller inside its ring; this makes it match the others until it lands. */
  grow: number;
}

export interface Drawn {
  movers: Mover[];
  /** How far the floodlight band travels across the second half. */
  sweep: { x: number; y: number };
}

export interface RevealData {
  freeze: string;
  last: string;
  boards: Record<Orientation, Drawn>;
}

/** The floodlight band's width, in board units. */
export const SWEEP = 10;

const BEHIND_RING = 0.6;

/** The slim facts the browser needs, movers in landing order. */
export function revealData(study: CaseStudy): RevealData {
  const order = landingOrder(study.players);
  const drawn = (orientation: Orientation): Drawn => {
    const board = seasonBoard(study, orientation);
    const flat = orientation === 'horizontal';
    return {
      sweep: {
        x: flat ? board.width / 2 - SWEEP : 0,
        y: flat ? 0 : board.height / 2 - SWEEP,
      },
      movers: order.map((player) => {
        const spot = board.magnets.find((m) => m.player_id === player.player_id)!;
        const hit = player.after.hit === true;
        return {
          key: player.key,
          hit,
          dx: spot.before.x - spot.after.x,
          dy: spot.before.y - spot.after.y,
          grow: hit ? board.radius / (board.hitRadius - BEHIND_RING) : 1,
        };
      }),
    };
  };
  return {
    freeze: study.freeze_date,
    last: study.matches.last_date ?? study.freeze_date,
    boards: { horizontal: drawn('horizontal'), vertical: drawn('vertical') },
  };
}

const OUT = `cubic-bezier(${ease.out.join(', ')})`;
const CHALK = `cubic-bezier(${ease.chalk.join(', ')})`;
const SNAP = springEasing(spring.magnet);
const ms = (seconds: number) => seconds * 1000;

const LIFT = 1.12;
const LIFT_END = 600;
const LINE_AT = 600;
const LIGHT_AT = 800;
const LIGHT_END = 1400;
const FIRST_AT = 1200;
const GAP = 800;
const TRAVEL = 500;
const COVER = 0.92;
const DIM = 0.2;

const move = (x: number, y: number, scale: number) => `translate(${x}px, ${y}px) scale(${scale})`;
/** A dash as long as the path (pathLength 1), pushed out of sight and drawn back in. */
const drawn = (share: number): Keyframe => ({
  strokeDasharray: '1 1',
  strokeDashoffset: 1 - share,
});

type Frame = [at: number, props: Keyframe, easing?: string];

/** Frames at absolute times become one step; a frame's easing runs to the next frame. */
function track(part: Part, player: string | undefined, ...frames: Frame[]): Step {
  const delay = frames[0]![0];
  const duration = frames[frames.length - 1]![0] - delay;
  return {
    part,
    player,
    delay,
    duration,
    easing: 'linear',
    keyframes: frames.map(([at, props, easing]) => ({
      ...props,
      offset: (at - delay) / duration,
      ...(easing && { easing }),
    })),
  };
}

const hold = (part: Part, props: Keyframe, player?: string): Step =>
  track(part, player, [0, props], [1, props]);

const fade = (part: Part, at: number, from: number, to: number, player?: string): Step =>
  track(part, player, [at, { opacity: from }, OUT], [at + ms(dur.base), { opacity: to }]);

/** The board as it waits: dark second half, no magnets, start rings, trails, stamps or line. */
export function waitingSteps({ movers }: Drawn): Step[] {
  const gone = { opacity: 0 };
  return [
    hold('cover', { opacity: COVER, transform: 'none' }),
    hold('hit-line', { opacity: 0, ...drawn(0) }),
    hold('hit-label', gone),
    hold('halfway', gone),
    hold('halfway-dash', { opacity: 1 }),
    hold('date', gone),
    hold('closing', gone),
    // Hidden, not only clear, so the keyboard cannot land on a button that is not there yet.
    hold('replay', { opacity: 0, visibility: 'hidden' }),
    ...movers.flatMap((m) => [
      hold('magnet', { opacity: 0, transform: move(m.dx, m.dy, m.grow) }, m.key),
      hold('solid', { opacity: 1 }, m.key),
      hold('ring', gone, m.key),
      hold('name', gone, m.key),
      hold('stamp', gone, m.key),
      hold('trail', { opacity: 0, ...drawn(0) }, m.key),
      hold('start-ring', gone, m.key),
      hold('start-name', gone, m.key),
      hold('cut', gone, m.key),
      hold('cut-label', gone, m.key),
    ]),
  ];
}

/** One magnet falls onto its starting place, then its name and the cut mark show. */
export function dropSteps(m: Mover): Step[] {
  const marks = SNAP.duration * 0.6;
  return [
    track(
      'magnet',
      m.key,
      [0, { opacity: 0, transform: move(m.dx, m.dy, m.grow * 1.5) }, SNAP.css],
      [SNAP.duration, { opacity: 1, transform: move(m.dx, m.dy, m.grow) }],
    ),
    ...(['start-name', 'cut', 'cut-label'] as const).map((part) => fade(part, marks, 0, 1, m.key)),
  ];
}

export interface Reveal {
  steps: Step[];
  duration: number;
  /** When the running date leaves the freeze date and when it reaches the last match. */
  dates: { from: number; to: number };
}

export function revealSteps({ movers, sweep }: Drawn): Reveal {
  const stop = FIRST_AT + GAP * Math.max(0, movers.length - 1) + 1000;
  const total = stop + 700;
  const steps: Step[] = [
    track(
      'dim',
      undefined,
      [0, { opacity: 0 }, OUT],
      [LIFT_END, { opacity: DIM }],
      [stop - 400, { opacity: DIM }, OUT],
      [stop, { opacity: 0 }],
    ),
    fade('halfway', LINE_AT, 0, 1),
    fade('halfway-dash', LINE_AT, 1, 0),
    track(
      'cover',
      undefined,
      [LIGHT_AT, { opacity: COVER, transform: 'scale(1)' }, CHALK],
      [LIGHT_END - 1, { opacity: COVER, transform: 'var(--cover-off)' }],
      [LIGHT_END, { opacity: 0, transform: 'scale(1)' }],
    ),
    track(
      'sweep',
      undefined,
      [LIGHT_AT, { opacity: 0, transform: 'translate(0px, 0px)' }, CHALK],
      [(LIGHT_AT + LIGHT_END) / 2, { opacity: 1 }],
      [LIGHT_END, { opacity: 0, transform: `translate(${sweep.x}px, ${sweep.y}px)` }],
    ),
    track(
      'hit-line',
      undefined,
      [LIGHT_AT + 100, { opacity: 0, ...drawn(0) }, CHALK],
      [LIGHT_END, { opacity: 1, ...drawn(1) }],
    ),
    fade('hit-label', LIGHT_END - 200, 0, 1),
    // The clock: it runs for the whole reveal, so its end is the reveal's end.
    track(
      'date',
      undefined,
      [0, { opacity: 0 }],
      [LINE_AT, { opacity: 0 }],
      [LINE_AT + ms(dur.fast), { opacity: 1 }],
      [total, { opacity: 1 }],
    ),
    fade('closing', stop, 0, 1),
    track(
      'replay',
      undefined,
      [stop + 400, { opacity: 0, visibility: 'hidden' }, OUT],
      [stop + 400 + ms(dur.base), { opacity: 1, visibility: 'visible' }],
    ),
  ];
  movers.forEach((m, i) => {
    const leave = FIRST_AT + GAP * i;
    const land = leave + TRAVEL;
    steps.push(
      track(
        'magnet',
        m.key,
        [0, { opacity: 1, transform: move(m.dx, m.dy, m.grow) }, OUT],
        [LIFT_END, { opacity: 1, transform: move(m.dx, m.dy, m.grow * LIFT) }],
        [leave, { opacity: 1, transform: move(m.dx, m.dy, m.grow * LIFT) }, CHALK],
        [land, { opacity: 1, transform: move(0, 0, LIFT) }, SNAP.css],
        [land + SNAP.duration, { opacity: 1, transform: move(0, 0, 1) }],
      ),
      track(
        'shadow',
        m.key,
        [0, { transform: 'translate(0px, 0px)' }, OUT],
        [LIFT_END, { transform: 'translate(0px, 0.6px)' }],
        [land, { transform: 'translate(0px, 0.6px)' }, OUT],
        [land + ms(dur.fast), { transform: 'translate(0px, 0px)' }],
      ),
      track(
        'trail',
        m.key,
        [leave, { opacity: 0, ...drawn(0) }, CHALK],
        [land, { opacity: 0.7, ...drawn(1) }],
      ),
      fade('start-ring', leave, 0, 0.55, m.key),
      track(
        'start-name',
        m.key,
        [leave, { opacity: 1 }, OUT],
        [leave + ms(dur.fast), { opacity: 0 }],
      ),
      fade('solid', land, 1, 0, m.key),
      track(
        'ring',
        m.key,
        [land, { opacity: 0, transform: 'scale(1.7)' }, SNAP.css],
        [land + SNAP.duration, { opacity: 1, transform: 'scale(1)' }],
      ),
      fade('name', land + 100, 0, 1, m.key),
      fade('stamp', land + 250, 0, 1, m.key),
    );
  });
  return { steps, duration: total, dates: { from: LINE_AT, to: stop } };
}
