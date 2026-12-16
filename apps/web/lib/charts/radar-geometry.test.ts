import { describe, expect, it } from 'vitest';
import { atRadius, polar, wrapAxisLabel, type RadarFrame } from './radar-geometry';

const FRAME: RadarFrame = { cx: 100, cy: 100, radius: 50 };

describe('radar geometry', () => {
  it('puts axis 0 straight above the centre', () => {
    const p = atRadius(FRAME, 0, 4, 50);
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(50);
  });

  it('runs clockwise: axis 1 of 4 is to the right', () => {
    const p = atRadius(FRAME, 1, 4, 50);
    expect(p.x).toBeCloseTo(150);
    expect(p.y).toBeCloseTo(100);
  });

  it('scales a percentile to the frame radius and clamps it to 0-100', () => {
    expect(polar(FRAME, 1, 4, 50).x).toBeCloseTo(125);
    expect(polar(FRAME, 1, 4, 250).x).toBeCloseTo(150);
    expect(polar(FRAME, 1, 4, -10).x).toBeCloseTo(100);
  });

  it('wraps to a narrower line length when asked', () => {
    expect(wrapAxisLabel('Expected assists per 90', 8)).toEqual(['Expected', 'assists', 'per 90']);
  });
});
