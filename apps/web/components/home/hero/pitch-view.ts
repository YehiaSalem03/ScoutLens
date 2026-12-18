/**
 * The hero pitch's geometry, shared by the server-rendered placeholder (lines only) and the live
 * pitch so the two sit on exactly the same lines. Everything is in the pitch's SVG user units,
 * oriented through `toSvg`; the goals sit just outside the line, so they are placed directly.
 */
import {
  PITCH_LENGTH,
  PITCH_WIDTH,
  toSvg,
  type Orientation,
  type Point,
} from '@/components/pitch/coords';

/** Room around the lines so the goals and a wide mark are never clipped. */
const PAD = 3;
const MID = PITCH_WIDTH / 2;

export function heroViewBox(o: Orientation): string {
  const [w, h] = o === 'horizontal' ? [PITCH_LENGTH, PITCH_WIDTH] : [PITCH_WIDTH, PITCH_LENGTH];
  return `${-PAD} ${-PAD} ${w + 2 * PAD} ${h + 2 * PAD}`;
}

const n = (v: number) => Math.round(v * 1000) / 1000;

function rectPath(a: Point, b: Point): string {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(b.x - a.x);
  const h = Math.abs(b.y - a.y);
  return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
}

function circlePath(c: Point, r: number): string {
  return `M${n(c.x - r)} ${n(c.y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** The pitch markings as path strings, in the order they are chalked on. */
export function pitchLinePaths(o: Orientation): string[] {
  const p = (x: number, y: number) => toSvg(x, y, o);
  const box = (x1: number, y1: number, x2: number, y2: number) => rectPath(p(x1, y1), p(x2, y2));
  const goal = (atAttackEnd: boolean) => {
    // Goals are 8 yards wide and 2 deep, outside the line.
    const [a, b] = atAttackEnd
      ? [p(PITCH_LENGTH, MID - 4), p(PITCH_LENGTH, MID + 4)]
      : [p(0, MID - 4), p(0, MID + 4)];
    const out =
      o === 'horizontal' ? { x: atAttackEnd ? 2 : -2, y: 0 } : { x: 0, y: atAttackEnd ? -2 : 2 };
    return rectPath(a, { x: b.x + out.x, y: b.y + out.y });
  };
  const centre = p(PITCH_LENGTH / 2, MID);
  const half = [p(PITCH_LENGTH / 2, 0), p(PITCH_LENGTH / 2, PITCH_WIDTH)] as const;
  return [
    box(0, 0, PITCH_LENGTH, PITCH_WIDTH),
    `M${n(half[0].x)} ${n(half[0].y)}L${n(half[1].x)} ${n(half[1].y)}`,
    circlePath(centre, 10),
    box(0, MID - 22, 18, MID + 22),
    box(PITCH_LENGTH - 18, MID - 22, PITCH_LENGTH, MID + 22),
    box(0, MID - 10, 6, MID + 10),
    box(PITCH_LENGTH - 6, MID - 10, PITCH_LENGTH, MID + 10),
    goal(false),
    goal(true),
    circlePath(p(12, MID), 0.35),
    circlePath(p(PITCH_LENGTH - 12, MID), 0.35),
    circlePath(centre, 0.35),
  ];
}

/** The mouth of the goal the team attacks: its centre, and the rectangle behind the line. */
export function goalMouth(o: Orientation): {
  centre: Point;
  net: { x: number; y: number; width: number; height: number };
} {
  const a = toSvg(PITCH_LENGTH, MID - 4, o);
  const b = toSvg(PITCH_LENGTH, MID + 4, o);
  const centre = toSvg(PITCH_LENGTH, MID, o);
  return o === 'horizontal'
    ? { centre, net: { x: PITCH_LENGTH, y: a.y, width: 2, height: b.y - a.y } }
    : { centre, net: { x: a.x, y: -2, width: b.x - a.x, height: 2 } };
}
