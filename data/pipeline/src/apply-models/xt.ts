/**
 * Expected-threat grid, applied to events in the pipeline.
 *
 * Design position: the grid is a 12 x 8 table of numbers exported by data/ml (ml/xt). The
 * cell lookup here is the same arithmetic as `cell_index` in Python, and `xtAddedSql`
 * generates the same arithmetic for DuckDB so the value is computed at INSERT time (one pass
 * over ~650k moves, no row-by-row UPDATE). A test pins the SQL to this function; a one-cell
 * drift between them would shift every value without failing anything else.
 *
 * `xt_added` rules (docs/PLAN.md s9): a successful pass or carry gets xT(end) - xT(start); a
 * FAILED pass gets 0 (it reaches no cell); every other event type, and a move missing a
 * coordinate, is NULL (not applicable / unknown, never a silent 0).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';

/** Where `python -m ml.xt.run` writes the grid (committed, tiny, derived: no StatsBomb rows). */
export const XT_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'xt');

export interface XtGrid {
  grid_id: string;
  l: number;
  w: number;
  pitch: { length: number; width: number };
  /** values[row][col]: row = y bin from y = 0, col = x bin from the own goal line. */
  values: number[][];
}

export interface XtEventInput {
  type: string;
  outcome: string | null;
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
}

export async function loadXtGrid(dir: string = XT_EXPORT_DIR): Promise<XtGrid> {
  const grid = JSON.parse(await readFile(join(dir, 'xt_grid.json'), 'utf8')) as XtGrid;
  if (grid.values.length !== grid.w || grid.values.some((r) => r.length !== grid.l))
    throw new Error(`xt_grid.json values are not ${grid.w} rows of ${grid.l}`);
  return grid;
}

/** Flat cell index `row * l + col`; points off the pitch clip to the edge cell. */
export function xtCell(grid: XtGrid, x: number, y: number): number {
  const col = Math.min(Math.max(Math.floor((x / grid.pitch.length) * grid.l), 0), grid.l - 1);
  const row = Math.min(Math.max(Math.floor((y / grid.pitch.width) * grid.w), 0), grid.w - 1);
  return row * grid.l + col;
}

export function xtValue(grid: XtGrid, x: number, y: number): number {
  const cell = xtCell(grid, x, y);
  return (grid.values[Math.floor(cell / grid.l)] as number[])[cell % grid.l] as number;
}

/** `events.xt_added` for one event (see the module header for the rules). */
export function xtAdded(grid: XtGrid, e: XtEventInput): number | null {
  if (e.type !== 'Pass' && e.type !== 'Carry') return null;
  if (e.type === 'Pass' && e.outcome !== 'Complete') return 0;
  if (e.x === null || e.y === null || e.end_x === null || e.end_y === null) return null;
  return xtValue(grid, e.end_x, e.end_y) - xtValue(grid, e.x, e.y);
}

function cellSql(grid: XtGrid, x: string, y: string): string {
  const col = `least(greatest(floor((${x} / ${grid.pitch.length.toFixed(1)}) * ${grid.l})::INTEGER, 0), ${grid.l - 1})`;
  const row = `least(greatest(floor((${y} / ${grid.pitch.width.toFixed(1)}) * ${grid.w})::INTEGER, 0), ${grid.w - 1})`;
  return `(${row} * ${grid.l} + ${col})`;
}

/**
 * A SQL expression over an `events` row giving `xt_added` exactly as `xtAdded` does. The
 * grid is inlined as a list literal (DuckDB lists are 1-based).
 */
export function xtAddedSql(grid: XtGrid): string {
  const flat = `[${grid.values
    .flat()
    .map((v) => v.toString())
    .join(', ')}]`;
  const at = (x: string, y: string): string => `(${flat})[${cellSql(grid, x, y)} + 1]`;
  return `CASE
    WHEN type NOT IN ('Pass', 'Carry') THEN NULL
    WHEN type = 'Pass' AND outcome IS DISTINCT FROM 'Complete' THEN 0.0
    WHEN x IS NULL OR y IS NULL OR end_x IS NULL OR end_y IS NULL THEN NULL
    ELSE ${at('end_x', 'end_y')} - ${at('x', 'y')}
  END`;
}
