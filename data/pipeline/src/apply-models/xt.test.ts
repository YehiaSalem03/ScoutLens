import { describe, expect, it } from 'vitest';
import { openDuck, rows } from '../build/duck.ts';
import { XT_EXPORT_DIR, loadXtGrid, xtAddedSql, xtCell, xtValue } from './xt.ts';
import type { XtGrid } from './xt.ts';

interface XtEventInput {
  type: string;
  outcome: string | null;
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
}

/** The `xt_added` rules in TypeScript: what the SQL is checked against. */
function xtAdded(grid: XtGrid, e: XtEventInput): number | null {
  if (e.type !== 'Pass' && e.type !== 'Carry') return null;
  if (e.type === 'Pass' && e.outcome !== 'Complete') return 0;
  if (e.x === null || e.y === null || e.end_x === null || e.end_y === null) return null;
  return xtValue(grid, e.end_x, e.end_y) - xtValue(grid, e.x, e.y);
}

/** 2 x 2 toy on the 120 x 80 pitch with distinct, easy values: [[1, 2], [3, 4]] (row = y bin). */
const TOY: XtGrid = {
  grid_id: 'xt-toy',
  l: 2,
  w: 2,
  pitch: { length: 120, width: 80 },
  values: [
    [1, 2],
    [3, 4],
  ],
};

const move = (over: Partial<XtEventInput>): XtEventInput => ({
  type: 'Pass',
  outcome: 'Complete',
  x: 30,
  y: 20,
  end_x: 90,
  end_y: 60,
  ...over,
});

describe('xT cell lookup', () => {
  it('indexes row = y bin, col = x bin, and clips off-pitch points to the edge', () => {
    expect(xtCell(TOY, 30, 20)).toBe(0);
    expect(xtCell(TOY, 90, 20)).toBe(1);
    expect(xtCell(TOY, 30, 60)).toBe(2);
    expect(xtCell(TOY, 120, 80)).toBe(3);
    expect(xtCell(TOY, -3, -3)).toBe(0);
    expect(xtValue(TOY, 90, 60)).toBe(4);
  });
});

describe('xtAdded', () => {
  it('is xT(end) - xT(start) for a complete pass and for a carry', () => {
    expect(xtAdded(TOY, move({}))).toBe(3); // 4 - 1
    expect(xtAdded(TOY, move({ type: 'Carry', outcome: null }))).toBe(3);
    expect(xtAdded(TOY, move({ end_x: 30, end_y: 20 }))).toBe(0); // in place
    expect(xtAdded(TOY, move({ end_x: 30, end_y: 20, x: 90, y: 60 }))).toBe(-3); // backwards loses value
  });

  it('is 0 for a failed pass, whatever its end point (a failed move reaches no cell)', () => {
    expect(xtAdded(TOY, move({ outcome: 'Incomplete' }))).toBe(0);
    expect(xtAdded(TOY, move({ outcome: 'Out', end_x: null, end_y: null }))).toBe(0);
  });

  it('is NULL for other event types and for a move missing a coordinate', () => {
    expect(xtAdded(TOY, move({ type: 'Shot', outcome: 'Goal' }))).toBeNull();
    expect(xtAdded(TOY, move({ end_x: null }))).toBeNull();
    expect(xtAdded(TOY, move({ type: 'Carry', outcome: null, y: null }))).toBeNull();
  });
});

describe('xtAddedSql matches xtAdded', () => {
  it('agrees on every branch, on a toy grid and on the exported grid', async () => {
    const real = await loadXtGrid();
    const cases: XtEventInput[] = [
      move({}),
      move({ type: 'Carry', outcome: null }),
      move({ outcome: 'Incomplete' }),
      move({ type: 'Shot', outcome: 'Goal' }),
      move({ end_x: null }),
      move({ x: 119.99, y: 79.99, end_x: 60, end_y: 40 }),
      move({ x: 120, y: 80, end_x: 0, end_y: 0 }), // clipped edges
      move({ x: -2, y: 85, end_x: 125, end_y: -1 }),
      move({ x: 60, y: 40, end_x: 72, end_y: 50 }), // exactly on cell boundaries
      ...Array.from({ length: 200 }, (_, i) =>
        move({
          x: (i * 37.3) % 120,
          y: (i * 11.7) % 80,
          end_x: (i * 53.9) % 120,
          end_y: (i * 29.1) % 80,
        }),
      ),
    ];
    for (const grid of [TOY, real]) {
      const duck = await openDuck();
      try {
        await duck.conn.run(
          `CREATE TABLE events (id INT, type TEXT, outcome TEXT, x DOUBLE, y DOUBLE, end_x DOUBLE, end_y DOUBLE)`,
        );
        const lit = (v: number | string | null): string =>
          v === null ? 'NULL' : typeof v === 'string' ? `'${v}'` : String(v);
        await duck.conn.run(
          `INSERT INTO events VALUES ${cases
            .map(
              (c, i) =>
                `(${i}, ${lit(c.type)}, ${lit(c.outcome)}, ${lit(c.x)}, ${lit(c.y)}, ${lit(c.end_x)}, ${lit(c.end_y)})`,
            )
            .join(', ')}`,
        );
        const out = await rows<{ id: number; v: number | null }>(
          duck.conn,
          `SELECT id::INTEGER AS id, ${xtAddedSql(grid)} AS v FROM events ORDER BY id`,
        );
        out.forEach((r, i) => {
          const expected = xtAdded(grid, cases[i] as XtEventInput);
          if (expected === null) expect(r.v).toBeNull();
          else expect(r.v).toBeCloseTo(expected, 12);
        });
      } finally {
        duck.close();
      }
    }
  });
});

describe('exported grid', () => {
  it('loads as a 12 x 8 table with the goal mouth worth the most', async () => {
    const grid = await loadXtGrid(XT_EXPORT_DIR);
    expect(grid.grid_id).toMatch(/^xt-[0-9a-f]{8}$/);
    expect([grid.l, grid.w]).toEqual([12, 8]);
    const all = grid.values.flat();
    expect(all.every((v) => v >= 0 && v < 1)).toBe(true);
    // The cell in front of goal beats the own-goal-line cell on the same row.
    expect(xtValue(grid, 115, 40)).toBeGreaterThan(xtValue(grid, 5, 40) * 10);
  });
});
