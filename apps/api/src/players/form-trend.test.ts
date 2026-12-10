import { MatchWindow } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { TeamMatch } from './context';
import { formModeFor, rollingForm, windowPer90, type MatchStat } from './form-trend';

const matches = (n: number): TeamMatch[] =>
  Array.from({ length: n }, (_, i) => ({
    matchId: `m${i + 1}`,
    number: i + 1,
    date: `2099-01-${String(i + 1).padStart(2, '0')}`,
  }));

const stat = (minutes: number, xg: number, xa: number): MatchStat => ({
  minutes,
  parts: { xg, xa },
});

describe('rollingForm', () => {
  it('computes xG + xA per 90 over the span, hand-checked', () => {
    // Two 90-minute matches: xG 0.4 + 0.2, xA 0.1 + 0.3 -> (0.6 + 0.4) * 90 / 180 = 0.5.
    const stats = new Map([
      ['m1', stat(90, 0.4, 0.1)],
      ['m2', stat(90, 0.2, 0.3)],
    ]);
    const pts = rollingForm(matches(2), stats, 5, 180);
    expect(pts[0]?.value).toBeNull(); // 90 minutes is under the bar
    expect(pts[1]?.value).toBeCloseTo(0.5, 10);
    expect(pts[1]?.parts['xg']).toBeCloseTo(0.3, 10);
  });

  it('keeps a missed match on the axis as a gap with no minutes, and does not count it as a zero', () => {
    const stats = new Map([
      ['m1', stat(90, 0.9, 0)],
      ['m3', stat(90, 0.9, 0)],
    ]);
    const pts = rollingForm(matches(3), stats, 5, 180);
    expect(pts.map((p) => p.played)).toEqual([true, false, true]);
    expect(pts[1]?.minutes).toBe(0);
    // m3: (0.9 + 0.9) * 90 / 180 = 0.9; a zero for m2 would have given 0.6.
    expect(pts[2]?.value).toBeCloseTo(0.9, 10);
  });

  it('forgets matches older than the rolling span', () => {
    const stats = new Map(
      matches(4).map((m, i) => [m.matchId, stat(90, i === 0 ? 5 : 0, 0)] as const),
    );
    const pts = rollingForm(matches(4), stats, 2, 90);
    expect(pts[1]?.value).toBeCloseTo(2.5, 10);
    expect(pts[2]?.value).toBeCloseTo(0, 10);
  });
});

describe('windowPer90 and the recent-versus-previous comparison', () => {
  it('uses equal-length windows and has no comparison with fewer than 2N matches', () => {
    const stats = new Map(matches(10).map((m) => [m.matchId, stat(90, 0.5, 0)] as const));
    const w = MatchWindow.resolve('last_5', 10);
    const prev = w.previous();
    expect(prev.window?.size).toBe(5);
    expect(windowPer90(prev.window!.select(matches(10)), stats).value).toBeCloseTo(0.5, 10);
    expect(MatchWindow.resolve('last_5', 9).previous().window).toBeNull();
  });
});

describe('formModeFor', () => {
  it('reads defenders on defensive actions, attackers on xG + xA, and has no mode for goalkeepers', () => {
    expect(formModeFor('CB')).toBe('defence');
    expect(formModeFor('FB')).toBe('defence');
    expect(formModeFor('ST')).toBe('attack');
    expect(formModeFor('DM_CM')).toBe('attack');
    expect(formModeFor('GK')).toBeNull();
    expect(formModeFor(null)).toBeNull();
  });
});
