/**
 * Pitch geometry in StatsBomb's 120 x 80 frame.
 *
 * Design position: pure functions with no I/O, because every one of them has been
 * a silent-wrong-answer bug somewhere (a mirrored pressing map, a cone that counts
 * the keeper). They are tested against hand-solved cases.
 */

export const PITCH_LENGTH = 120;
export const PITCH_WIDTH = 80;
/** Goal posts sit at y = 36 and y = 44 on the line x = 120 (StatsBomb spec: goal is 8 yards wide). */
export const GOAL_POST_LOW_Y = 36;
export const GOAL_POST_HIGH_Y = 44;

export interface Point {
  x: number;
  y: number;
}

/**
 * Re-expresses a point from one team's frame in the opposing team's frame.
 * Every event is recorded with its own team attacking left to right (trap 1), so an
 * opponent's event must be flipped before PPDA, field tilt or a team defensive map.
 */
export function flipFrame(p: Point): Point {
  return { x: PITCH_LENGTH - p.x, y: PITCH_WIDTH - p.y };
}

/**
 * Expresses an event's location in the HOME team's frame: home events unchanged,
 * away events flipped. A single shared frame is what makes two teams comparable.
 */
export function toHomeFrame(p: Point, actingTeamId: number, homeTeamId: number): Point {
  return actingTeamId === homeTeamId ? p : flipFrame(p);
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Inclusive point-in-triangle test (a point on an edge counts as inside). */
export function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

export interface FreezeFrameEntry {
  location: Point;
  isTeammate: boolean;
  isGoalkeeper: boolean;
  /** StatsBomb player id of the entry, when present. */
  playerId?: number | null;
}

/**
 * Opponents standing inside the triangle shooter -> both posts, goalkeeper excluded
 * (the keeper is a separate feature: gk_distance / gk_off_line).
 */
export function defendersInCone(shooter: Point, frame: FreezeFrameEntry[]): number {
  const postA: Point = { x: PITCH_LENGTH, y: GOAL_POST_LOW_Y };
  const postB: Point = { x: PITCH_LENGTH, y: GOAL_POST_HIGH_Y };
  return frame.filter(
    (f) => !f.isTeammate && !f.isGoalkeeper && inTriangle(f.location, shooter, postA, postB),
  ).length;
}

/** The opposing goalkeeper's player id from the freeze frame, or null (no frame, or no keeper in it). */
export function goalkeeperId(frame: FreezeFrameEntry[]): number | null {
  return frame.find((f) => !f.isTeammate && f.isGoalkeeper)?.playerId ?? null;
}

/** The opposing goalkeeper's distance from the shot and how far he stands off his line, or nulls. */
export function goalkeeperFeatures(
  shooter: Point,
  frame: FreezeFrameEntry[],
): { gk_distance: number | null; gk_off_line: number | null } {
  const gk = frame.find((f) => !f.isTeammate && f.isGoalkeeper);
  if (!gk) return { gk_distance: null, gk_off_line: null };
  return {
    gk_distance: distance(shooter, gk.location),
    gk_off_line: PITCH_LENGTH - gk.location.x,
  };
}
