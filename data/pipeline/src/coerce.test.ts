import { describe, expect, it } from 'vitest';
import { CoercionStats, flag, idOf, int, nameOf, num, opt, point, point3 } from './coerce.ts';

describe('num', () => {
  it('accepts finite numbers and numeric strings', () => {
    expect(num(3.5)).toBe(3.5);
    expect(num(0)).toBe(0);
    expect(num(' 12.25 ')).toBe(12.25);
  });
  it('returns null for NaN, Infinity, blanks and junk', () => {
    for (const bad of [NaN, Infinity, '', '  ', 'abc', null, undefined, {}, [], true]) {
      expect(num(bad)).toBeNull();
    }
  });
});

describe('int', () => {
  it('rejects fractions instead of truncating them', () => {
    expect(int(7)).toBe(7);
    expect(int('8')).toBe(8);
    expect(int(7.5)).toBeNull();
  });
});

describe('opt', () => {
  it('turns absent, null and blank into null but keeps falsy real values', () => {
    expect(opt(undefined)).toBeNull();
    expect(opt(null)).toBeNull();
    expect(opt('   ')).toBeNull();
    expect(opt(0)).toBe(0);
    expect(opt(false)).toBe(false);
    expect(opt('Right Foot')).toBe('Right Foot');
  });
  it('absent body_part on a pass is NULL, not a default foot', () => {
    const pass: { pass: { body_part?: { name: string } } } = { pass: {} };
    expect(nameOf(pass.pass.body_part)).toBeNull();
  });
});

describe('flag', () => {
  it('absent under_pressure is false by spec; only literal true is true', () => {
    const event: { under_pressure?: boolean } = {};
    expect(flag(event.under_pressure)).toBe(false);
    expect(flag(true)).toBe(true);
    expect(flag('true')).toBe(false);
    expect(flag(1)).toBe(false);
    expect(flag(null)).toBe(false);
  });
});

describe('object helpers', () => {
  it('nameOf and idOf read {id,name} objects defensively', () => {
    expect(nameOf({ id: 1, name: 'Goal' })).toBe('Goal');
    expect(nameOf({ id: 1 })).toBeNull();
    expect(nameOf('x')).toBeNull();
    expect(idOf({ id: 4, name: 'a' })).toBe(4);
    expect(idOf(undefined)).toBeNull();
  });
  it('point needs two finite numbers', () => {
    expect(point([60, 40])).toEqual({ x: 60, y: 40 });
    expect(point([60, 40, 1.2])).toEqual({ x: 60, y: 40 });
    expect(point([60])).toBeNull();
    expect(point([60, 'x'])).toBeNull();
    expect(point(undefined)).toBeNull();
  });
});

describe('CoercionStats', () => {
  it('reports per-field null rates, sorted', () => {
    const stats = new CoercionStats();
    stats.record('pass.body_part', true);
    stats.record('pass.body_part', false);
    stats.record('event.x', true);
    expect(stats.report()).toEqual([
      { field: 'event.x', total: 1, nulls: 0, nullRate: 0 },
      { field: 'pass.body_part', total: 2, nulls: 1, nullRate: 0.5 },
    ]);
  });
});

describe('point3', () => {
  it('keeps z when present and gives null (not 0) for a 2D point', () => {
    expect(point3([120, 40, 1.1])).toEqual({ x: 120, y: 40, z: 1.1 });
    expect(point3([60, 20])).toEqual({ x: 60, y: 20, z: null });
  });
  it('is null when x or y is malformed, and z is null when it is not a number', () => {
    expect(point3([1])).toBeNull();
    expect(point3(['a', 2, 3])).toBeNull();
    expect(point3([1, 2, 'high'])).toEqual({ x: 1, y: 2, z: null });
  });
});
