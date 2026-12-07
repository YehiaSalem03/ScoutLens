import { describe, expect, it } from 'vitest';
import { FactRegistry } from './facts';

const evidence = { cardRef: 'key_metrics_table', field: 'xg_per90' };

describe('FactRegistry', () => {
  it('assigns sequential f-ids', () => {
    const reg = new FactRegistry();
    const a = reg.register({ kind: 'number', value: 0.42, display: '0.42', evidence });
    const b = reg.register({
      kind: 'player',
      value: 'Jamie Vardy',
      display: 'Jamie Vardy',
      evidence,
    });
    expect([a.id, b.id]).toEqual(['f1', 'f2']);
    expect(reg.size).toBe(2);
  });

  it('returns the same fact for an identical registration', () => {
    const reg = new FactRegistry();
    const a = reg.register({ kind: 'number', value: 0.42, display: '0.42', evidence });
    const b = reg.register({ kind: 'number', value: 0.42, display: '0.42', evidence });
    expect(b).toBe(a);
    expect(reg.size).toBe(1);
  });

  it('keeps the same value from different evidence as separate facts', () => {
    const reg = new FactRegistry();
    reg.register({ kind: 'number', value: 3, display: '3', evidence });
    reg.register({
      kind: 'number',
      value: 3,
      display: '3',
      evidence: { ...evidence, field: 'goals' },
    });
    expect(reg.size).toBe(2);
  });

  it('rejects a fact whose evidence names no source', () => {
    const reg = new FactRegistry();
    expect(() =>
      reg.register({ kind: 'number', value: 1, display: '1', evidence: { field: 'x' } }),
    ).toThrow();
  });

  it('looks facts up by id and kind', () => {
    const reg = new FactRegistry();
    reg.register({ kind: 'cause', value: 'Mahrez', display: 'Mahrez', evidence });
    expect(reg.has('f1')).toBe(true);
    expect(reg.has('f2')).toBe(false);
    expect(reg.kindOf('f1')).toBe('cause');
    expect(reg.ofKind('cause')).toHaveLength(1);
    expect(reg.get('f9')).toBeUndefined();
  });

  it('keeps ids independent across registries so a copied placeholder cannot resolve', () => {
    const a = new FactRegistry();
    const b = new FactRegistry();
    a.register({ kind: 'number', value: 1, display: '1', evidence });
    expect(b.has('f1')).toBe(false);
  });
});
