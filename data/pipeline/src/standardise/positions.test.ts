import { describe, expect, it } from 'vitest';
import { modePositionGroup, positionGroupOf } from './positions.ts';

/** StatsBomb's 25 position names, and the group each must map to (docs/PLAN.md s9). */
const MAPPING: Record<string, string> = {
  Goalkeeper: 'GK',
  'Center Back': 'CB',
  'Left Center Back': 'CB',
  'Right Center Back': 'CB',
  'Left Back': 'FB',
  'Right Back': 'FB',
  'Left Wing Back': 'FB',
  'Right Wing Back': 'FB',
  'Center Defensive Midfield': 'DM_CM',
  'Left Defensive Midfield': 'DM_CM',
  'Right Defensive Midfield': 'DM_CM',
  'Center Midfield': 'DM_CM',
  'Left Center Midfield': 'DM_CM',
  'Right Center Midfield': 'DM_CM',
  'Left Midfield': 'AM_W',
  'Right Midfield': 'AM_W',
  'Center Attacking Midfield': 'AM_W',
  'Left Attacking Midfield': 'AM_W',
  'Right Attacking Midfield': 'AM_W',
  'Left Wing': 'AM_W',
  'Right Wing': 'AM_W',
  'Center Forward': 'ST',
  'Left Center Forward': 'ST',
  'Right Center Forward': 'ST',
  'Secondary Striker': 'ST',
};

describe('positionGroupOf', () => {
  it('maps all 25 StatsBomb positions', () => {
    expect(Object.keys(MAPPING)).toHaveLength(25);
    for (const [name, group] of Object.entries(MAPPING)) expect(positionGroupOf(name)).toBe(group);
  });
  it('returns null for unknown names and substitutes', () => {
    expect(positionGroupOf('Substitute')).toBeNull();
    expect(positionGroupOf(undefined)).toBeNull();
  });
});

describe('modePositionGroup', () => {
  it('is the group with the most minutes, not the first listed (trap 5)', () => {
    expect(
      modePositionGroup([
        { positionGroup: 'FB', minutes: 30 },
        { positionGroup: 'CB', minutes: 65.8 },
      ]),
    ).toBe('CB');
  });
  it('sums minutes of the same group across spells', () => {
    expect(
      modePositionGroup([
        { positionGroup: 'ST', minutes: 20 },
        { positionGroup: 'AM_W', minutes: 30 },
        { positionGroup: 'ST', minutes: 20 },
      ]),
    ).toBe('ST');
  });
  it('breaks ties toward the group seen first and ignores ungrouped spells', () => {
    expect(
      modePositionGroup([
        { positionGroup: null, minutes: 90 },
        { positionGroup: 'DM_CM', minutes: 45 },
        { positionGroup: 'AM_W', minutes: 45 },
      ]),
    ).toBe('DM_CM');
    expect(modePositionGroup([])).toBeNull();
  });
});
