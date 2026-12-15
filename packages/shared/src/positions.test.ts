import { describe, expect, it } from 'vitest';
import { POSITION_GROUPS, STATSBOMB_POSITIONS, formationLabel, pitchPositionOf } from './index';

describe('STATSBOMB_POSITIONS', () => {
  it('covers the 25 StatsBomb names, each on the pitch and in a known group', () => {
    const all = Object.entries(STATSBOMB_POSITIONS);
    expect(all).toHaveLength(25);
    for (const [name, p] of all) {
      expect(p.x, name).toBeGreaterThanOrEqual(0);
      expect(p.x, name).toBeLessThanOrEqual(100);
      expect(p.y, name).toBeGreaterThanOrEqual(0);
      expect(p.y, name).toBeLessThanOrEqual(100);
      expect(POSITION_GROUPS).toContain(p.group);
    }
  });

  it('puts left on the left and right on the right, for the same line', () => {
    const left = pitchPositionOf('Left Midfield');
    const right = pitchPositionOf('Right Midfield');
    expect(left && right && left.x < 50 && right.x > 50 && left.y === right.y).toBe(true);
  });

  it('returns null for a name it does not know', () => {
    expect(pitchPositionOf('Substitute')).toBeNull();
    expect(pitchPositionOf(null)).toBeNull();
  });
});

describe('formationLabel', () => {
  it('dashes the digits', () => {
    expect(formationLabel('4231')).toBe('4-2-3-1');
    expect(formationLabel(442)).toBe('4-4-2');
    expect(formationLabel('41212')).toBe('4-1-2-1-2');
  });
  it('leaves a non-numeric value as it is', () => {
    expect(formationLabel('diamond')).toBe('diamond');
  });
});
