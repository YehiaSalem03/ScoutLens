/**
 * The one place StatsBomb coordinates become SVG coordinates (PLAN section 8).
 *
 * Design position: every pitch component draws in StatsBomb yards (120 x 80, attacking toward
 * x = 120, y = 0 at the top) and calls `toSvg` for every point. The vertical orientation is a
 * quarter turn counter-clockwise (attack points up), done here and nowhere else, so a shot cannot
 * land in the wrong half because one component rotated its own marks. Points are clamped into the
 * pitch: the provider occasionally reports a coordinate a hair outside the lines, and a mark
 * drawn off the SVG would vanish without an error.
 */
export const PITCH_LENGTH = 120;
export const PITCH_WIDTH = 80;

export type Orientation = 'horizontal' | 'vertical';
/**
 * `attacking` shows only the half the team attacks (x >= 60), where shots live; `third` shows the
 * attacking third (x >= 80), where most of them are taken.
 */
export type Crop = 'full' | 'attacking' | 'third';

export interface Point {
  x: number;
  y: number;
}

export interface ViewBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** StatsBomb (x along the pitch, y across) to SVG user units for the given orientation. */
export function toSvg(x: number, y: number, orientation: Orientation = 'horizontal'): Point {
  const cx = clamp(x, 0, PITCH_LENGTH);
  const cy = clamp(y, 0, PITCH_WIDTH);
  return orientation === 'horizontal' ? { x: cx, y: cy } : { x: cy, y: PITCH_LENGTH - cx };
}

export function viewBoxFor(orientation: Orientation = 'horizontal', crop: Crop = 'full'): ViewBox {
  const depth =
    crop === 'full' ? PITCH_LENGTH : crop === 'attacking' ? PITCH_LENGTH / 2 : PITCH_LENGTH / 3;
  if (orientation === 'horizontal') {
    return { minX: PITCH_LENGTH - depth, minY: 0, width: depth, height: PITCH_WIDTH };
  }
  return { minX: 0, minY: 0, width: PITCH_WIDTH, height: depth };
}

export function viewBoxAttr(box: ViewBox): string {
  return `${box.minX} ${box.minY} ${box.width} ${box.height}`;
}

/** A heatmap bin as an SVG rectangle (bin 0,0 is the top-left of the horizontal pitch). */
export function binRect(
  bx: number,
  by: number,
  grid: { cols: number; rows: number },
  orientation: Orientation = 'horizontal',
): { x: number; y: number; width: number; height: number } {
  const w = PITCH_LENGTH / grid.cols;
  const h = PITCH_WIDTH / grid.rows;
  const a = toSvg(bx * w, by * h, orientation);
  const b = toSvg((bx + 1) * w, (by + 1) * h, orientation);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}
