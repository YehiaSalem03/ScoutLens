import { describe, expect, it } from 'vitest';
import { ungroundedNumbers } from './search-intent-gate';

const base = {
  pos: 'ST' as const,
  ageMin: null,
  ageMax: null,
  minMinutes: null,
  archetype: null,
  weights: [],
  min: [],
};

describe('ungroundedNumbers', () => {
  it('accepts numbers the text states, including the open side of under and over', () => {
    expect(
      ungroundedNumbers(
        { ...base, ageMax: 23, ageMin: 31, minMinutes: 1500 },
        'under 24, over 30, 1500 minutes',
      ),
    ).toEqual([]);
  });

  it('flags every number the text does not contain', () => {
    expect(
      ungroundedNumbers(
        { ...base, ageMax: 21, minMinutes: 2000, min: [{ metric_id: 'pressures', min: 80 }] },
        'striker who presses',
      ),
    ).toEqual(['ageMax 21', 'minMinutes 2000', 'min pressures 80']);
  });

  it('accepts a preset default and the default weight', () => {
    expect(
      ungroundedNumbers(
        {
          ...base,
          archetype: 'poacher',
          minMinutes: 900,
          weights: [{ metric_id: 'np_goals', weight: 3 }],
        },
        'poacher',
      ),
    ).toEqual([]);
    expect(
      ungroundedNumbers({ ...base, weights: [{ metric_id: 'pressures', weight: 2 }] }, 'presses'),
    ).toEqual([]);
    expect(
      ungroundedNumbers({ ...base, weights: [{ metric_id: 'pressures', weight: 3 }] }, 'presses'),
    ).toEqual(['weight pressures 3']);
  });
});
