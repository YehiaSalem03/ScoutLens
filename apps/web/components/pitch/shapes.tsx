/**
 * Mark shapes. Colour never carries meaning alone (PLAN section 8): every category also has its
 * own shape, so the maps stay readable in greyscale print and for colour-blind readers.
 */
import type { SVGProps } from 'react';

export type Shape = 'circle' | 'diamond' | 'square' | 'triangle' | 'cross';

/** Unicode twins of the shapes, for legends. */
export const SHAPE_GLYPH: Record<Shape, string> = {
  circle: '●',
  diamond: '◆',
  square: '■',
  triangle: '▲',
  cross: '✚',
};

export function shapePath(shape: Shape, cx: number, cy: number, r: number): string {
  switch (shape) {
    case 'diamond':
      return `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
    case 'square':
      return `M${cx - r} ${cy - r}H${cx + r}V${cy + r}H${cx - r}Z`;
    case 'triangle':
      return `M${cx} ${cy - r}L${cx + r} ${cy + r * 0.8}L${cx - r} ${cy + r * 0.8}Z`;
    case 'cross': {
      const t = r * 0.38;
      return `M${cx - t} ${cy - r}H${cx + t}V${cy - t}H${cx + r}V${cy + t}H${cx + t}V${cy + r}H${cx - t}V${cy + t}H${cx - r}V${cy - t}H${cx - t}Z`;
    }
    default:
      return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }
}

export function ShapeMark({
  shape,
  cx,
  cy,
  r,
  ...rest
}: { shape: Shape; cx: number; cy: number; r: number } & Omit<SVGProps<SVGPathElement>, 'd'>) {
  return <path d={shapePath(shape, cx, cy, r)} {...rest} />;
}
