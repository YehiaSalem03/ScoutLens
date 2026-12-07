import { describe, expect, it } from 'vitest';
import {
  defendersInCone,
  flipFrame,
  goalkeeperFeatures,
  inTriangle,
  toHomeFrame,
} from './geometry.ts';
import type { FreezeFrameEntry } from './geometry.ts';

describe('coordinate frames', () => {
  it('flips an opponent point to the other attacking direction (120-x, 80-y)', () => {
    expect(flipFrame({ x: 102, y: 68 })).toEqual({ x: 18, y: 12 });
    expect(flipFrame(flipFrame({ x: 33.3, y: 7 }))).toEqual({ x: 33.3, y: 7 });
  });

  it('keeps home events and flips away events in the home frame', () => {
    expect(toHomeFrame({ x: 100, y: 20 }, 1, 1)).toEqual({ x: 100, y: 20 });
    expect(toHomeFrame({ x: 100, y: 20 }, 2, 1)).toEqual({ x: 20, y: 60 });
  });
});

describe('inTriangle', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 4, y: 0 };
  const c = { x: 0, y: 4 };
  it('includes interior and edge points, excludes outside', () => {
    expect(inTriangle({ x: 1, y: 1 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 2, y: 2 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 3, y: 3 }, a, b, c)).toBe(false);
    expect(inTriangle({ x: -1, y: 1 }, a, b, c)).toBe(false);
  });
});

describe('defendersInCone', () => {
  const shooter = { x: 108, y: 38 };
  const e = (
    x: number,
    y: number,
    isTeammate: boolean,
    isGoalkeeper: boolean,
  ): FreezeFrameEntry => ({
    location: { x, y },
    isTeammate,
    isGoalkeeper,
  });
  // Hand-solved: from (108,38) the cone at x=115 spans y in [36.83, 41.5], at x=112 spans [37.33, 40].
  const frame = [
    e(119, 40.2, false, true),
    e(115, 39.5, false, false),
    e(112, 39, false, false),
    e(110, 30, false, false),
    e(100, 38, true, false),
  ];

  it('counts opponents in the cone and ignores the keeper, teammates and wide defenders', () => {
    expect(defendersInCone(shooter, frame)).toBe(2);
  });

  it('is zero with an empty frame', () => {
    expect(defendersInCone(shooter, [])).toBe(0);
  });

  it('reads keeper distance and how far he is off his line', () => {
    const gk = goalkeeperFeatures(shooter, frame);
    expect(gk.gk_off_line).toBeCloseTo(1, 10);
    expect(gk.gk_distance).toBeCloseTo(Math.hypot(11, 2.2), 10);
  });

  it('returns nulls when no opposing keeper is in the frame', () => {
    expect(goalkeeperFeatures(shooter, [e(110, 30, false, false)])).toEqual({
      gk_distance: null,
      gk_off_line: null,
    });
  });
});
