import { describe, expect, it } from 'vitest';
import { BALL_SPEED } from './ball-speed';
import { metricById } from './metrics-catalog';

describe('BALL_SPEED', () => {
  it('scales the 120 x 80 data pitch to 105 x 68 metres', () => {
    expect(120 * BALL_SPEED.metresPerX).toBeCloseTo(105);
    expect(80 * BALL_SPEED.metresPerY).toBeCloseTo(68);
  });

  it('stays out of the metric catalog, so it moves no data version', () => {
    expect(metricById(BALL_SPEED.id)).toBeUndefined();
  });
});
