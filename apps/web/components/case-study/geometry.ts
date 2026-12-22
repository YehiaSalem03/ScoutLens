/**
 * Where every magnet of the case study sits, for the board lying flat (`horizontal`) and turned
 * upright for phones (`vertical`). Units are SVG user units of the board's own `width` x `height`,
 * so a drawing can use them in a viewBox or as percentages.
 *
 * Design position: pure, and used by every drawing (page, Home band, preview image). On the season
 * board the halfway line is the freeze date: standing among players in the same position runs
 * towards the top (flat) or the right (upright), depth is the player's role, and each magnet moves
 * exactly half a board. On the pick board a magnet may be nudged to clear a neighbour, but never
 * across the hit line, so a miss cannot look like a hit.
 */
import { POSITION_GROUPS, type PositionGroupId } from '@scoutlens/shared';
import type { Orientation } from '@/components/pitch/coords';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import { cutStanding, standing } from './story';

export interface Point {
  x: number;
  y: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Board {
  width: number;
  height: number;
  /** Magnet radius. Two centres are never closer than twice this. */
  radius: number;
}

const SEASON: Record<Orientation, Board> = {
  horizontal: { width: 120, height: 80, radius: 4.5 },
  // 5.2 of 80 units is a magnet of 44px on a 343px board.
  vertical: { width: 80, height: 120, radius: 5.2 },
};
/** Room between the board's edge and the centre of a magnet at standing 0 or 100. */
const SEASON_PAD = 8;
const TICK_GAP = 0.6;
const TICK_LENGTH = 3;

/** Where a standing of 0-100 falls on the season board: a y lying flat, an x upright. */
export function standingAt(orientation: Orientation, value: number): number {
  const { height, width } = SEASON[orientation];
  const share = Math.max(0, Math.min(100, value)) / 100;
  return orientation === 'horizontal'
    ? SEASON_PAD + (1 - share) * (height - 2 * SEASON_PAD)
    : SEASON_PAD + share * (width - 2 * SEASON_PAD);
}

export interface SeasonMagnet {
  player_id: number;
  key: CaseStudyPlayer['key'];
  /** At the freeze, from the ScoutLens rank. */
  before: Point;
  /** After it, half a board away, from the second-half percentile. */
  after: Point;
  /** False when the player had no rank or no percentile and rests at the bottom of the scale. */
  ranked: boolean;
  scored: boolean;
  /** Where the last pick's place fell for this position, marked beside the starting place. */
  cut: Segment | null;
}

export interface SeasonBoard extends Board {
  halfway: Segment;
  centre: Point & { radius: number };
  /** The hit line, across the second half only. */
  hitLine: Segment;
  /** In the order of `study.players`. */
  magnets: SeasonMagnet[];
}

const depthOf = (p: CaseStudyPlayer): number =>
  p.position_group === null ? POSITION_GROUPS.length : POSITION_GROUPS.indexOf(p.position_group);

export function seasonBoard(study: CaseStudy, orientation: Orientation): SeasonBoard {
  const board = SEASON[orientation];
  const flat = orientation === 'horizontal';
  const half = (flat ? board.width : board.height) / 2;
  const at = (depth: number, value: number): Point =>
    flat
      ? { x: depth, y: standingAt(orientation, value) }
      : { x: standingAt(orientation, value), y: depth };
  const deepestFirst = [...study.players].sort(
    (a, b) => depthOf(a) - depthOf(b) || a.player_id - b.player_id,
  );

  const magnets = study.players.map((player): SeasonMagnet => {
    const depth = (half * (deepestFirst.indexOf(player) + 1)) / (deepestFirst.length + 1);
    const was = standing(player.rank, player.pool_size);
    const is = player.after.percentile;
    const before = at(depth, was ?? 0);
    const cut = cutStanding(player.pool_size, study.picks_per_group);
    const beside = board.radius + TICK_GAP;
    const line = cut === null ? 0 : standingAt(orientation, cut);
    return {
      player_id: player.player_id,
      key: player.key,
      before,
      after: at(half + depth, is ?? 0),
      ranked: was !== null,
      scored: is !== null,
      cut:
        cut === null
          ? null
          : flat
            ? { x1: before.x + beside, y1: line, x2: before.x + beside + TICK_LENGTH, y2: line }
            : { x1: line, y1: before.y + beside, x2: line, y2: before.y + beside + TICK_LENGTH },
    };
  });

  const hit = standingAt(orientation, study.hit_percentile);
  return {
    ...board,
    halfway: flat
      ? { x1: half, y1: 0, x2: half, y2: board.height }
      : { x1: 0, y1: half, x2: board.width, y2: half },
    centre: { x: board.width / 2, y: board.height / 2, radius: 10 },
    hitLine: flat
      ? { x1: half, y1: hit, x2: board.width, y2: hit }
      : { x1: hit, y1: half, x2: hit, y2: board.height },
    magnets,
  };
}

/* The pick board: a lane per position, height (flat) or distance along (upright) by percentile. */

const PICK_RADIUS = 22;
const PICK_PAD = 24;
const SPACING = 2 * PICK_RADIUS + 2;
/** Flat: at this width or wider on screen, a magnet is at least 44px. */
const FLAT_WIDTH = 1000;
const FLAT_HEIGHT = 520;
/** Upright: a phone's content width. */
const UPRIGHT_WIDTH = 340;
/** Upright: room above a lane's first row for its name. */
const LANE_LABEL = 28;
const STEP = 4;

export interface PickInput {
  player_id: number;
  position_group: PositionGroupId;
  percentile: number;
  hit: boolean;
}

export interface Lane {
  position_group: PositionGroupId;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PickBoard extends Board {
  lanes: Lane[];
  /** `nudged`: moved off its exact height to clear a neighbour (only ever on the flat board). */
  magnets: (Point & { player_id: number; nudged: boolean })[];
  hitLine: Segment;
}

const along = (percentile: number, length: number): number =>
  PICK_PAD + (Math.max(0, Math.min(100, percentile)) / 100) * (length - 2 * PICK_PAD);

const clear = (at: Point, others: readonly Point[]): boolean =>
  others.every((o) => Math.hypot(o.x - at.x, o.y - at.y) >= SPACING);

/** 0, -4, 4, -8, 8 and so on, out to `reach`. */
function offsets(reach: number): number[] {
  const out = [0];
  for (let d = STEP; d <= reach; d += STEP) out.push(-d, d);
  return out;
}

const bestFirst = (a: PickInput, b: PickInput): number =>
  b.percentile - a.percentile || a.player_id - b.player_id;

/** One try at a given height; null when a lane is too full for it. */
function placeFlat(
  entries: readonly PickInput[],
  groups: readonly PositionGroupId[],
  hitPercentile: number,
  height: number,
): PickBoard | null {
  const laneWidth = FLAT_WIDTH / Math.max(1, groups.length);
  const y = (percentile: number) => height - along(percentile, height);
  const line = y(hitPercentile);
  const magnets: PickBoard['magnets'] = [];
  const sideways = offsets(laneWidth / 2 - PICK_RADIUS - 1);
  const upAndDown = offsets(height);

  for (const [i, group] of groups.entries()) {
    const middle = laneWidth * (i + 0.5);
    const taken: Point[] = [];
    for (const entry of entries.filter((e) => e.position_group === group).sort(bestFirst)) {
      let spot: Point | null = null;
      for (const dy of upAndDown) {
        const at = y(entry.percentile) + dy;
        if (at < PICK_RADIUS || at > height - PICK_RADIUS || at <= line !== entry.hit) continue;
        const dx = sideways.find((d) => clear({ x: middle + d, y: at }, taken));
        if (dx !== undefined) {
          spot = { x: middle + dx, y: at };
          break;
        }
      }
      if (!spot) return null;
      taken.push(spot);
      const nudged = spot.y !== y(entry.percentile);
      magnets.push({ player_id: entry.player_id, ...spot, nudged });
    }
  }

  return {
    width: FLAT_WIDTH,
    height,
    radius: PICK_RADIUS,
    lanes: groups.map((position_group, i) => ({
      position_group,
      x: laneWidth * i,
      y: 0,
      width: laneWidth,
      height,
    })),
    magnets,
    hitLine: { x1: 0, y1: line, x2: FLAT_WIDTH, y2: line },
  };
}

function placeUpright(
  entries: readonly PickInput[],
  groups: readonly PositionGroupId[],
  hitPercentile: number,
): PickBoard {
  const magnets: PickBoard['magnets'] = [];
  const lanes: Lane[] = [];
  let top = 0;
  for (const position_group of groups) {
    const taken: Point[] = [];
    let lowest = top + LANE_LABEL + PICK_RADIUS;
    for (const entry of entries
      .filter((e) => e.position_group === position_group)
      .sort(bestFirst)) {
      const spot = { x: along(entry.percentile, UPRIGHT_WIDTH), y: top + LANE_LABEL + PICK_RADIUS };
      while (!clear(spot, taken)) spot.y += SPACING;
      lowest = Math.max(lowest, spot.y);
      taken.push(spot);
      // Rows carry no value here, so a new row moves nothing off its figure.
      magnets.push({ player_id: entry.player_id, ...spot, nudged: false });
    }
    const height = lowest + PICK_RADIUS + STEP - top;
    lanes.push({ position_group, x: 0, y: top, width: UPRIGHT_WIDTH, height });
    top += height;
  }
  const line = along(hitPercentile, UPRIGHT_WIDTH);
  return {
    width: UPRIGHT_WIDTH,
    height: top,
    radius: PICK_RADIUS,
    lanes,
    magnets,
    hitLine: { x1: line, y1: 0, x2: line, y2: top },
  };
}

export function pickBoard(
  entries: readonly PickInput[],
  groups: readonly PositionGroupId[],
  hitPercentile: number,
  orientation: Orientation,
): PickBoard {
  if (orientation === 'vertical') return placeUpright(entries, groups, hitPercentile);
  // A crowded lane gets a taller board, which spreads the percentiles further apart.
  for (let height = FLAT_HEIGHT; ; height += 2 * SPACING) {
    const board = placeFlat(entries, groups, hitPercentile, height);
    if (board) return board;
  }
}
