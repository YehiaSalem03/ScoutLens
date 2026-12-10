import { describe, expect, it } from 'vitest';
import type { Flag } from '../anomalies/anomalies';
import { buildEvidencePack } from './evidence';

const flag: Flag = {
  label: 'm5',
  value: 0.9,
  previous: 0.3,
  delta: 0.6,
  delta_pct: 200,
  series_name: 'form',
};

describe('buildEvidencePack', () => {
  it('ranks causes by size and gives each its share of the swing', () => {
    const pack = buildEvidencePack({
      flagged: [flag],
      contributors: [
        { name: 'xA', delta: 0.1 },
        { name: 'xG', delta: 0.5 },
      ],
      swing: 0.6,
      basis: 'rolling 5',
    });
    expect(pack.causes.map((c) => c.name)).toEqual(['xG', 'xA']);
    expect(pack.causes[0]?.share_pct).toBe(83.3);
    expect(pack.coverage_pct).toBe(100);
    expect(pack.caveat).toBeNull();
  });

  it('adds a coverage caveat when the named causes explain under half the swing', () => {
    const pack = buildEvidencePack({
      flagged: [flag],
      contributors: [{ name: 'xG', delta: 0.2 }],
      swing: 0.6,
      basis: 'rolling 5',
    });
    expect(pack.coverage_pct).toBe(33.3);
    expect(pack.caveat).toMatch(/33\.3%/);
  });

  it('does not divide by a zero swing', () => {
    const pack = buildEvidencePack({
      flagged: [],
      contributors: [{ name: 'xG', delta: 0 }],
      swing: 0,
      basis: 'b',
    });
    expect(pack.coverage_pct).toBeNull();
    expect(pack.causes[0]?.share_pct).toBeNull();
    expect(pack.caveat).toBeNull();
  });
});
