import { describe, expect, it } from 'vitest';
import type { Orientation } from '@/components/pitch/coords';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { makeCaseStudy } from '@/test/case-study';
import { seasonBoard } from './geometry';
import { crosses, LINE_CLEAR, overlaps, seasonLabels, wrap, type Box } from './season-labels';

const study = makeCaseStudy();
const ORIENTATIONS: Orientation[] = ['horizontal', 'vertical'];
const words = { hitLine: 'Hit line', cut: 'Top 3' };
const longest = Object.values(caseStudyStrings.stamps).reduce((a, b) =>
  b.length > a.length ? b : a,
);

/** Every mix of heights a few players could end at, the crowded ones included. */
const HEIGHTS = [
  [100, 100, 100],
  [68, 67, 66],
  [0, 0, 0],
  [95, 35, 90],
  [75, 75, 20],
  [null, 5, 100],
];

describe.each(ORIENTATIONS)('season labels, %s', (o) => {
  it.each(HEIGHTS)('stay on the board and clear of each other at %s, %s, %s', (...heights) => {
    const players = study.players.map((p, i) => ({
      ...p,
      after: { ...p.after, percentile: heights[i]!, hit: (heights[i] ?? 0) >= 67 },
    }));
    const board = seasonBoard({ ...study, players }, o);
    const labels = seasonLabels(
      board,
      players.map((p) => ({ name: 'Featherstonehaugh', stamp: longest, hit: p.after.hit })),
      o,
      words,
    );
    for (const [i, label] of labels.entries()) {
      expect(label.box.x1).toBeGreaterThanOrEqual(0);
      expect(label.box.y1).toBeGreaterThanOrEqual(0);
      expect(label.box.x2).toBeLessThanOrEqual(board.width);
      expect(label.box.y2).toBeLessThanOrEqual(board.height);
      expect(label.stamp.map((l) => l.text).join(' ')).toBe(longest);
      for (const other of labels.slice(i + 1)) expect(overlaps(label.box, other.box)).toBe(false);
      for (const magnet of board.magnets) {
        const disc: Box = {
          x1: magnet.after.x - board.radius,
          y1: magnet.after.y - board.radius,
          x2: magnet.after.x + board.radius,
          y2: magnet.after.y + board.radius,
        };
        expect(overlaps(label.box, disc)).toBe(false);
      }
    }
  });
});

it('puts a label above a hit and below anyone else when there is room', () => {
  const players = study.players.map((p, i) => ({
    ...p,
    after: { ...p.after, percentile: i === 0 ? 30 : 70, hit: i !== 0 },
  }));
  const board = seasonBoard({ ...study, players }, 'horizontal');
  const [below, above] = seasonLabels(
    board,
    players.map((p) => ({ name: 'Ash', stamp: 'Missed', hit: p.after.hit })),
    'horizontal',
    words,
  );
  expect(below!.box.y1).toBeGreaterThan(board.magnets[0]!.after.y);
  expect(above!.box.y2).toBeLessThan(board.magnets[1]!.after.y);
});

it('keeps upright labels clear of the hit line', () => {
  const players = study.players.map((p, i) => ({
    ...p,
    after: { ...p.after, percentile: [90, 35, 72][i]!, hit: i !== 1 },
  }));
  const board = seasonBoard({ ...study, players }, 'vertical');
  const labels = seasonLabels(
    board,
    players.map((p) => ({ name: 'Ash', stamp: longest, hit: p.after.hit })),
    'vertical',
    words,
  );
  const line = board.hitLine.x1;
  for (const { box } of labels) {
    const gap = Math.max(box.x1 - line, line - box.x2);
    // Labels wholly in the first half are above the line's end.
    if (box.y2 > board.hitLine.y1) expect(gap).toBeGreaterThanOrEqual(LINE_CLEAR);
  }
});

it('wraps on words and sees a line through a box', () => {
  expect(wrap('Not picked, not proven wrong', 18, 2.1)).toEqual([
    'Not picked, not',
    'proven wrong',
  ]);
  const box = { x1: 2, y1: 2, x2: 4, y2: 4 };
  expect(crosses({ x1: 0, y1: 3, x2: 10, y2: 3 }, box)).toBe(true);
  expect(crosses({ x1: 0, y1: 5, x2: 10, y2: 5 }, box)).toBe(false);
  expect(crosses({ x1: 0, y1: 0, x2: 1, y2: 1 }, box)).toBe(false);
});
