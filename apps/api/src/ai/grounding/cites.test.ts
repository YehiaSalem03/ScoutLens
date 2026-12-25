import { describe, expect, it } from 'vitest';
import { figure, type Figure } from '../agent/data/figures';
import { annotate, formatFigure, splitCites } from './cites';
import { FactRegistry } from './facts';

const read = (data: Record<string, unknown>) => {
  const registry = new FactRegistry();
  return { out: JSON.parse(annotate({ data }, registry, 'q1')), registry };
};

describe('annotate', () => {
  it('cites a figure and its percentile, and names the band', () => {
    const { out, registry } = read({
      name: 'Alan Testman',
      goals: figure(0.5083, 'Alan Testman goals per 90', 'per 90', { percentile: 91.2 }),
    });
    expect(out).toEqual({
      name: 'Alan Testman',
      goals: '0.51 [f1] per 90 (91st percentile [f2], elite)',
    });
    expect(registry.get('f1')).toMatchObject({
      value: 0.5083,
      display: '0.51',
      band: 'excellent',
      kind: 'number',
      evidence: { toolHandle: 'q1', field: 'Alan Testman goals per 90' },
    });
    expect(registry.get('f2')).toMatchObject({ value: 91.2, display: '91', unit: 'percentile' });
  });

  it('walks nested rows, marks drivers as causes and passes on the sample warning', () => {
    const { out, registry } = read({
      rows: [
        { pass: figure(87.779, 'pass completion', '%', { sample: 'small sample' }) },
        { drivers: figure(-3.6, 'goals from finishing', 'goals', { driver: true }) },
        { strength: figure(22, 'centre-back strength', 'percentile') },
      ],
      match_id: 7,
    });
    expect(out.rows[0].pass).toBe('87.78% [f1] (small sample)');
    expect(out.rows[1].drivers).toBe('-3.6 [f2]');
    expect(out.rows[2].strength).toBe('22nd percentile [f3] (weak)');
    expect(out['match id']).toBe(7);
    expect(registry.get('f1')?.lowSample).toBe(true);
    expect(registry.kindOf('f2')).toBe('cause');
    expect(registry.get('f3')?.band).toBe('below_average');
  });

  it('leaves a missing value alone', () => {
    const missing: Figure | null = figure(null, 'nothing');
    expect(read({ x: missing }).out).toEqual({ x: null });
  });

  it('writes counts and large figures whole', () => {
    expect([formatFigure(3378.4), formatFigure(19), formatFigure(1.254)]).toEqual([
      '3378',
      '19',
      '1.25',
    ]);
  });

  it('separates citations written together', () => {
    expect(splitCites('a [f1, f2; f3] b')).toBe('a [f1][f2][f3] b');
  });

  it('puts field names and position codes in words', () => {
    const { out } = read({ np_goals: 'x', aerial_win_pct: 'x', npxg: 'x', position: 'DM_CM' });
    expect(out).toEqual({
      'non-penalty goals': 'x',
      'aerial win rate': 'x',
      'non-penalty xG': 'x',
      position: 'central midfielder',
    });
  });

  it('says when fewer is better, and names a place as one in the list', () => {
    const { out } = read({
      lost: figure(1.3, 'dispossessed per 90', 'per 90', { percentile: 85, lower: true }),
      rank: figure(2, 'place on goals, place of 9', 'place'),
    });
    expect(out.lost).toMatch(/85th percentile \[f2\], strong; fewer is better here/);
    expect(out['place in this list']).toBe('2nd [f3]');
  });
});
