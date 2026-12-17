/**
 * Row readers for the pitch cards. Card rows are loose records (the envelope is shared by every
 * chart type), so each reader narrows them and DROPS a malformed row instead of throwing: one
 * bad row must not blank a whole map, and the dropped count is reported by the caller's label.
 */
import { PITCH_LENGTH, PITCH_WIDTH } from './coords';

type Row = Record<string, unknown>;

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}
/** A coordinate must be a finite number on the pitch (StatsBomb allows a hair outside). */
function coord(v: unknown, max: number): number | null {
  const n = num(v);
  return n !== null && n >= -1 && n <= max + 1 ? n : null;
}

export type ShotClass = 'goal' | 'on_target' | 'blocked' | 'off_target';

/** One reason behind a shot's xG: a feature group, its value for this shot, and its pull on the log-odds. */
export interface ShotReason {
  label: string;
  value: string | number | null;
  /** Positive raises the chance, negative lowers it. */
  pull: number;
}

/** `shots.xg_why` arrives as JSON text; anything unreadable is "no explanation", never an error. */
export function readReasons(raw: unknown): ShotReason[] | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as { top?: unknown };
    if (!Array.isArray(parsed.top)) return null;
    const out: ShotReason[] = [];
    for (const t of parsed.top as Row[]) {
      const pull = num(t.c);
      const label = str(t.label);
      if (pull === null || label === null) continue;
      const value = typeof t.v === 'number' || typeof t.v === 'string' ? t.v : null;
      out.push({ label, value, pull });
    }
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export interface ShotPoint {
  id: string;
  minute: number;
  x: number;
  y: number;
  xg: number | null;
  /** Post-shot xG: only on-target, non-penalty shots have one. */
  xgot: number | null;
  /** The top reasons behind the xG, or null when the model could not explain the shot. */
  reasons: ShotReason[] | null;
  outcome: string;
  cls: ShotClass;
  penalty: boolean;
  bodyPart: string | null;
  /** Where to watch the shot in the replay: the match and the event index, or null when the row has neither. */
  matchId: number | null;
  idx: number | null;
}

/** StatsBomb shot outcomes grouped into the four the legend names. */
export function classifyShot(outcome: string, isGoal: boolean): ShotClass {
  if (isGoal || outcome === 'Goal') return 'goal';
  if (outcome === 'Saved' || outcome === 'Saved to Post') return 'on_target';
  if (outcome === 'Blocked') return 'blocked';
  return 'off_target';
}

export function readShots(rows: readonly Row[]): ShotPoint[] {
  return rows.flatMap((r, i) => {
    const x = coord(r.x, PITCH_LENGTH);
    const y = coord(r.y, PITCH_WIDTH);
    if (x === null || y === null) return [];
    const outcome = str(r.outcome) ?? 'Unknown';
    return [
      {
        id: str(r.event_id) ?? `shot-${i}`,
        minute: num(r.minute) ?? 0,
        x,
        y,
        xg: num(r.xg),
        xgot: num(r.xgot),
        reasons: readReasons(r.xg_why),
        outcome,
        cls: classifyShot(outcome, r.is_goal === true),
        penalty: r.is_penalty === true,
        bodyPart: str(r.body_part),
        matchId: num(r.match_id),
        idx: num(r.idx),
      },
    ];
  });
}

export interface PassPoint {
  id: string;
  minute: number;
  x: number;
  y: number;
  endX: number;
  endY: number;
  outcome: string;
  complete: boolean;
  progressive: boolean;
  xt: number | null;
}

export function readPasses(rows: readonly Row[]): PassPoint[] {
  return rows.flatMap((r, i) => {
    const x = coord(r.x, PITCH_LENGTH);
    const y = coord(r.y, PITCH_WIDTH);
    const endX = coord(r.end_x, PITCH_LENGTH);
    const endY = coord(r.end_y, PITCH_WIDTH);
    if (x === null || y === null || endX === null || endY === null) return [];
    // A pass with no outcome is complete: StatsBomb only records an outcome on failure.
    const outcome = str(r.outcome) ?? 'Complete';
    return [
      {
        id: str(r.event_id) ?? `pass-${i}`,
        minute: num(r.minute) ?? 0,
        x,
        y,
        endX,
        endY,
        outcome,
        complete: outcome === 'Complete',
        progressive: r.is_progressive === true,
        xt: num(r.xt_added),
      },
    ];
  });
}

/** A pass that led to a shot: the pass line, and the xG of the shot it created. */
export interface ChancePoint {
  id: string;
  minute: number;
  x: number;
  y: number;
  endX: number;
  endY: number;
  /** xG of the shot that followed; the xA this pass is worth. */
  xg: number | null;
  assist: boolean;
  big: boolean;
}

export function readChances(rows: readonly Row[]): ChancePoint[] {
  return rows.flatMap((r, i) => {
    const x = coord(r.x, PITCH_LENGTH);
    const y = coord(r.y, PITCH_WIDTH);
    const endX = coord(r.end_x, PITCH_LENGTH);
    const endY = coord(r.end_y, PITCH_WIDTH);
    if (x === null || y === null || endX === null || endY === null) return [];
    return [
      {
        id: str(r.event_id) ?? `chance-${i}`,
        minute: num(r.minute) ?? 0,
        x,
        y,
        endX,
        endY,
        xg: num(r.shot_xg),
        assist: r.is_assist === true,
        big: r.is_big_chance === true,
      },
    ];
  });
}

export interface DefensivePoint {
  id: string;
  minute: number;
  x: number;
  y: number;
  kind: string;
  outcome: string | null;
}

export function readDefensive(rows: readonly Row[]): DefensivePoint[] {
  return rows.flatMap((r, i) => {
    const x = coord(r.x, PITCH_LENGTH);
    const y = coord(r.y, PITCH_WIDTH);
    const kind = str(r.type);
    if (x === null || y === null || kind === null) return [];
    return [
      {
        id: str(r.event_id) ?? `def-${i}`,
        minute: num(r.minute) ?? 0,
        x,
        y,
        kind,
        outcome: str(r.outcome),
      },
    ];
  });
}

export interface HeatBin {
  bx: number;
  by: number;
  touches: number;
}

export interface HeatGrid {
  cols: number;
  rows: number;
}

/** The API declares the grid in `meta.grid`; the PLAN fixes it at 24 x 16 when absent. */
export const DEFAULT_HEAT_GRID: HeatGrid = { cols: 24, rows: 16 };

export function readGrid(meta: Row | undefined): HeatGrid {
  const g = meta?.grid;
  if (g && typeof g === 'object') {
    const cols = num((g as Row).cols);
    const rows = num((g as Row).rows);
    if (cols !== null && rows !== null && cols > 0 && rows > 0) return { cols, rows };
  }
  return DEFAULT_HEAT_GRID;
}

export function readBins(rows: readonly Row[], grid: HeatGrid): HeatBin[] {
  return rows.flatMap((r) => {
    const bx = num(r.bx);
    const by = num(r.by);
    const touches = num(r.touches);
    if (bx === null || by === null || touches === null || touches <= 0) return [];
    if (bx < 0 || bx >= grid.cols || by < 0 || by >= grid.rows) return [];
    return [{ bx, by, touches }];
  });
}
