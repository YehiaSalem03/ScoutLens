import { describe, expect, it } from 'vitest';
import { blockMarks } from './block-marks';

const season = (...pts: number[]) =>
  pts.map((p, i) => ({ first: i * 5 + 1, last: i * 5 + 5, pts: p }));

describe('blockMarks', () => {
  it('points at the best, the worst and the turns', () => {
    expect(blockMarks(season(8, 3, 13, 9))).toEqual([
      [],
      ['fewest points per match', 'biggest drop from the stretch before'],
      ['most points per match of the season', 'biggest improvement on the stretch before'],
      [],
    ]);
  });

  it('compares per match, so a short last stretch is not the worst by default', () => {
    const marks = blockMarks([
      { first: 1, last: 5, pts: 5 },
      { first: 6, last: 8, pts: 5 },
    ]);
    expect(marks[1]).toContain('most points per match of the season');
  });

  it('says when stretches are level, and nothing about a flat season', () => {
    expect(blockMarks(season(10, 4, 10))[2]).toContain('joint most points per match of the season');
    expect(blockMarks(season(5, 5))).toEqual([[], []]);
  });
});
