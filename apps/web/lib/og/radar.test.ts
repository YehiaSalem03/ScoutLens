import { describe, expect, it } from 'vitest';
import { ogRadarLayout } from './radar';

const AXES = ['Goals', 'Expected assists per 90', 'Pressures', 'Dribbles'];

describe('ogRadarLayout', () => {
  const layout = ogRadarLayout(AXES, [100, 50, null, 0], 580, 430);

  it('draws a vertex per axis, a missing value at the centre', () => {
    expect(layout.dots).toHaveLength(4);
    const centre = layout.dots[2]!;
    expect(centre.x).toBeCloseTo(layout.frame.cx);
    expect(centre.y).toBeCloseTo(layout.frame.cy);
    expect(layout.dots[0]!.y).toBeCloseTo(layout.frame.cy - layout.frame.radius);
  });

  it('keeps the polygon and the spokes in step with the axes', () => {
    expect(layout.polygon.split(' ')).toHaveLength(4);
    expect(layout.spokes).toHaveLength(4);
    expect(layout.rings).toEqual([0.25, 0.5, 0.75, 1].map((r) => r * layout.frame.radius));
  });

  it('wraps long axis names and aligns labels away from the centre', () => {
    expect(layout.labels[1]!.lines.length).toBeGreaterThan(1);
    expect(layout.labels[1]!.align).toBe('left');
    expect(layout.labels[3]!.align).toBe('right');
    expect(layout.labels[0]!.align).toBe('center');
  });

  it('keeps every label inside the image', () => {
    for (const l of layout.labels) {
      expect(l.left).toBeGreaterThanOrEqual(0);
      expect(l.top).toBeGreaterThanOrEqual(0);
      expect(l.left + 150).toBeLessThanOrEqual(580 + 1);
    }
  });
});
