/**
 * How a move plays: where the ball goes and when, what a player is called on the pitch, and where
 * the name tags go so that nothing covers anything. Pure, so it is tested without a browser.
 */
import { PITCH_LENGTH, PITCH_WIDTH, type Point } from '@/components/pitch/coords';
import type { Moment, MomentAction, MomentPerson } from '@/lib/api';

/** The provider writes N'Golo with a doubled apostrophe. */
const wordsOf = (name: string) => name.replaceAll("''", "'").trim().split(/\s+/);

const PARTICLES = new Set(['van', 'von', 'de', 'der', 'den', 'da', 'di', 'del', 'du', 'le', 'la']);

/** "VvD" for Virgil van Dijk; a longer name gives the first and last letters only. */
export function initials(person: MomentPerson | null): string {
  if (!person) return '?';
  const words = wordsOf(person.name);
  const letters = words.map((w) => w.charAt(0));
  return (letters.length > 3 ? [letters[0], letters.at(-1)] : letters).join('');
}

/** The surname with its particles: "van Dijk", "Kanté". */
export function tagName(person: MomentPerson): string {
  const words = wordsOf(person.name);
  let from = words.length - 1;
  while (from > 1 && PARTICLES.has(words[from - 1]!.toLowerCase())) from -= 1;
  return words.slice(from).join(' ');
}

export interface Leg {
  /** The action it draws. */
  idx: number;
  /** A shot here covers an own goal too: both are struck at the goal. */
  kind: 'pass' | 'carry' | 'shot';
  from: Point;
  /** Past the goal line when the ball ends in the net. */
  to: Point;
  /** From the start of its step, in ms. */
  at: number;
  ms: number;
}

export interface StepPlan {
  /** The disc lights and the name is read before the ball moves. */
  lead: number;
  legs: Leg[];
  /** The whole step, in ms. */
  ms: number;
}

/** Where the ball lies once it is in: just past the goal line, between the posts. */
export const NET_X = PITCH_LENGTH + 1.5;
const POST = 3;

const FIRST_LEAD = 1000;
const LEAD = 550;
const TAIL = 150;
/** After the last touch: long enough to see a goal go in, shorter for a miss. */
const GOAL_HOLD = 900;
const HOLD = 400;
/** A move of twenty steps is still watched to the end. */
const LONGEST = 14_000;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

function legMs(kind: Leg['kind'], from: Point, to: Point): number {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (kind === 'pass') return clamp(250 + distance * 14, 350, 900);
  if (kind === 'carry') return clamp(distance * 45, 200, 1400);
  return clamp(250 + distance * 12, 350, 600);
}

/** The ball's journey for one action; null for one that does not move it. */
function journey(m: Moment, a: MomentAction): Omit<Leg, 'at' | 'ms'> | null {
  const from = { x: a.x, y: a.y };
  const net = (y: number) => ({
    x: NET_X,
    y: clamp(y, PITCH_WIDTH / 2 - POST, PITCH_WIDTH / 2 + POST),
  });
  if (a.kind === 'own_goal') return { idx: a.idx, kind: 'shot', from, to: net(a.y) };
  if (a.kind !== 'pass' && a.kind !== 'carry' && a.kind !== 'shot') return null;
  if (a.end_x === null || a.end_y === null) return null;
  const scored = m.goal && a.kind === 'shot' && a.idx === m.id;
  return {
    idx: a.idx,
    kind: a.kind,
    from,
    to: scored ? net(a.end_y) : { x: a.end_x, y: a.end_y },
  };
}

export function playPlan(m: Moment): StepPlan[] {
  const steps = m.steps.map((step, i) => {
    let at = i === 0 ? FIRST_LEAD : LEAD;
    const lead = at;
    const legs = step.actions.flatMap((action) => {
      const leg = journey(m, action);
      if (!leg) return [];
      const timed = { ...leg, at, ms: legMs(leg.kind, leg.from, leg.to) };
      at += timed.ms;
      return [timed];
    });
    const hold = i < m.steps.length - 1 ? TAIL : m.goal ? GOAL_HOLD : HOLD;
    return { lead, legs, ms: at + hold };
  });
  const total = steps.reduce((sum, s) => sum + s.ms, 0);
  if (total <= LONGEST) return steps;
  const by = LONGEST / total;
  return steps.map((s) => ({
    lead: s.lead * by,
    ms: s.ms * by,
    legs: s.legs.map((l) => ({ ...l, at: l.at * by, ms: l.ms * by })),
  }));
}

/** When, from the start of the last step, the last shot is struck and when it arrives. */
export function finalShot(plan: readonly StepPlan[]): { struck: number; in: number } {
  const last = plan.at(-1);
  const shot = last?.legs.findLast((l) => l.kind === 'shot') ?? last?.legs.at(-1);
  return shot ? { struck: shot.at, in: shot.at + shot.ms } : { struck: 0, in: last?.lead ?? 0 };
}

/** From the start of step `from` (1-based) to the strike of the last shot. */
export function untilShot(plan: readonly StepPlan[], from: number): number {
  return plan.slice(from - 1, -1).reduce((sum, s) => sum + s.ms, 0) + finalShot(plan).struck;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * The free place for a box nearest to where it is wanted: inside the pitch and over none of
 * `taken`. `around` are the spots tried first, in order; after them the whole pitch is searched.
 */
export function freeSpot(
  size: { width: number; height: number },
  around: readonly Point[],
  taken: readonly Box[],
  bounds: { width: number; height: number },
): Box {
  const boxAt = (c: Point): Box => ({
    x: clamp(c.x - size.width / 2, 0.5, bounds.width - size.width - 0.5),
    y: clamp(c.y - size.height / 2, 0.5, bounds.height - size.height - 0.5),
    ...size,
  });
  const covered = (box: Box) => taken.reduce((sum, other) => sum + overlap(box, other), 0);
  for (const spot of around) {
    const box = boxAt(spot);
    if (covered(box) === 0) return box;
  }
  const want = around[0] ?? { x: bounds.width / 2, y: bounds.height / 2 };
  let best = boxAt(want);
  let score = Infinity;
  for (let x = size.width / 2; x <= bounds.width; x += 2) {
    for (let y = size.height / 2; y <= bounds.height; y += 2) {
      const box = boxAt({ x, y });
      const value = covered(box) * 1000 + Math.hypot(x - want.x, y - want.y);
      if (value < score) [best, score] = [box, value];
    }
  }
  return best;
}

/** The spots beside a disc a tag is tried in: above and below first, then the sides and corners. */
export function beside(at: Point, radius: number, size: { width: number; height: number }) {
  const { width: w, height: h } = size;
  return [0.6, 3, 6].flatMap((gap) => {
    const dy = radius + gap + h / 2;
    const dx = radius + gap + w / 2;
    return [
      { x: at.x, y: at.y - dy },
      { x: at.x, y: at.y + dy },
      { x: at.x + dx, y: at.y },
      { x: at.x - dx, y: at.y },
      { x: at.x + dx * 0.8, y: at.y - dy },
      { x: at.x - dx * 0.8, y: at.y - dy },
      { x: at.x + dx * 0.8, y: at.y + dy },
      { x: at.x - dx * 0.8, y: at.y + dy },
    ];
  });
}
