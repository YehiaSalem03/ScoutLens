import { describe, expect, it } from 'vitest';
import type { Orientation } from '@/components/pitch/coords';
import { makeCaseStudy } from '@/test/case-study';
import {
  FALL_FONT,
  fallBoard,
  pickBoard,
  seasonBoard,
  standingAt,
  type Board,
  type PickInput,
  type Point,
} from './geometry';
import { boardEntries, scoredGroups } from './story';

const study = makeCaseStudy();
const ORIENTATIONS: Orientation[] = ['horizontal', 'vertical'];

function expectClear(board: Board, points: Point[]): void {
  for (const [i, a] of points.entries()) {
    expect(a.x).toBeGreaterThanOrEqual(board.radius);
    expect(a.x).toBeLessThanOrEqual(board.width - board.radius);
    expect(a.y).toBeGreaterThanOrEqual(board.radius);
    expect(a.y).toBeLessThanOrEqual(board.height - board.radius);
    for (const b of points.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * board.radius);
  }
}

describe.each(ORIENTATIONS)('season board, %s', (o) => {
  const flat = o === 'horizontal';

  it('keeps magnets apart and inside, each moving half a board', () => {
    const board = seasonBoard(study, o);
    expectClear(
      board,
      board.magnets.flatMap((m) => [m.before, m.after]),
    );
    for (const m of board.magnets) {
      const moved = flat ? m.after.x - m.before.x : m.after.y - m.before.y;
      expect(moved).toBeCloseTo((flat ? board.width : board.height) / 2);
    }
  });

  it('sets depth by role and standing by rank and percentile', () => {
    const [kante, mahrez, vardy] = seasonBoard(study, o).magnets;
    const depth = (p: Point) => (flat ? p.x : p.y);
    const height = (p: Point) => (flat ? p.y : p.x);
    expect(depth(kante!.before)).toBeLessThan(depth(mahrez!.before));
    expect(depth(mahrez!.before)).toBeLessThan(depth(vardy!.before));
    expect(height(mahrez!.after)).toBeCloseTo(standingAt(o, 90));
    const cut = flat ? mahrez!.cut!.y1 : mahrez!.cut!.x1;
    expect(cut).toBeCloseTo(standingAt(o, 70));
  });

  it('stays apart for one position, equal places and missing values', () => {
    const twin = study.players[0]!;
    const same = [1, 2, 3].map((id) => ({
      ...twin,
      player_id: id,
      rank: null,
      pool_size: 0,
      after: { ...twin.after, percentile: null },
    }));
    const board = seasonBoard({ ...study, players: same }, o);
    expectClear(
      board,
      board.magnets.flatMap((m) => [m.before, m.after]),
    );
    expect(board.magnets[0]).toMatchObject({ ranked: false, scored: false, cut: null });
    expect(seasonBoard({ ...study, players: [] }, o).magnets).toEqual([]);
  });
});

/** Far more than a study holds, bunched at the same percentiles on both sides of the line. */
const crowd: PickInput[] = Array.from({ length: 60 }, (_, i) => ({
  player_id: i,
  position_group: i < 50 ? 'CB' : 'ST',
  percentile: [100, 68, 67, 66, 0][i % 5]!,
  hit: i % 5 < 3,
}));

describe.each(ORIENTATIONS)('pick board, %s', (o) => {
  it.each([
    ['the invented study', boardEntries(study), scoredGroups(study)],
    ['a crowded lane', crowd, ['CB', 'ST'] as const],
  ])('places %s without overlap and on the right side of the line', (_, entries, groups) => {
    const board = pickBoard(entries, groups, 67, o);
    expect(board.magnets).toHaveLength(entries.length);
    expectClear(board, board.magnets);
    for (const m of board.magnets) {
      const entry = entries.find((e) => e.player_id === m.player_id)!;
      const above = o === 'horizontal' ? m.y <= board.hitLine.y1 : m.x >= board.hitLine.x1;
      expect(above).toBe(entry.hit);
      const lane = board.lanes.find((l) => l.position_group === entry.position_group)!;
      expect(m.x - board.radius).toBeGreaterThanOrEqual(lane.x);
      expect(m.x + board.radius).toBeLessThanOrEqual(lane.x + lane.width);
      expect(m.y - board.radius).toBeGreaterThanOrEqual(lane.y);
      expect(m.y + board.radius).toBeLessThanOrEqual(lane.y + lane.height);
    }
  });

  it('draws empty lanes when there is nothing to place', () => {
    const board = pickBoard([], ['CB', 'ST'], 67, o);
    expect(board.magnets).toEqual([]);
    expect(board.lanes).toHaveLength(2);
  });
});

it('says which magnets of the flat board left their exact height', () => {
  const alone = pickBoard([crowd[0]!], ['CB', 'ST'], 67, 'horizontal');
  expect(alone.magnets[0]!.nudged).toBe(false);
  expect(pickBoard(crowd, ['CB', 'ST'], 67, 'horizontal').magnets.some((m) => m.nudged)).toBe(true);
  expect(pickBoard(crowd, ['CB', 'ST'], 67, 'vertical').magnets.some((m) => m.nudged)).toBe(false);
});

describe.each(ORIENTATIONS)('season board marks, %s', (o) => {
  const board = seasonBoard(study, o);

  it('keeps a ring clear of the hit line from eight points above it', () => {
    const above = Math.abs(standingAt(o, 67 + 8) - standingAt(o, 67));
    // Half the line's own width, as drawn: 0.4 flat, 0.6 upright.
    expect(above - (o === 'horizontal' ? 0.2 : 0.3)).toBeGreaterThanOrEqual(board.hitRadius);
  });

  it('starts each cut mark at the edge of its own column, with a place for its words', () => {
    for (const m of board.magnets) {
      const from = o === 'horizontal' ? m.cut!.x1 - m.before.x : m.cut!.y1 - m.before.y;
      expect(from).toBeCloseTo(board.radius);
      expect(m.cutLabel!.x).toBeLessThan(board.width);
    }
  });
});

describe('the fall', () => {
  it.each([
    [90, 5],
    [70, 66],
    [69, 68],
    [100, 0],
    [2, 1],
    [99, 98],
  ])('from %s to %s keeps magnets and words apart and off the line', (from, to) => {
    const board = fallBoard(from, to, 67);
    expect(board.to.y - board.from.y).toBeGreaterThanOrEqual(2 * board.radius);
    for (const y of [board.from.y, board.to.y]) {
      expect(y).toBeGreaterThanOrEqual(board.radius);
      expect(y).toBeLessThanOrEqual(board.height - board.radius);
    }
    const box = (label: typeof board.fromLabel) => [label.y[0] - FALL_FONT, label.y[1] + 1];
    for (const label of [board.fromLabel, board.toLabel]) {
      const [top, bottom] = box(label);
      expect(top! >= board.hitLine.y1 || bottom! <= board.hitLine.y1 + 0.3).toBe(true);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(label.y[1]).toBeLessThanOrEqual(board.height);
    }
    expect(box(board.toLabel)[0]).toBeGreaterThanOrEqual(board.fromLabel.y[1]);
  });
});
