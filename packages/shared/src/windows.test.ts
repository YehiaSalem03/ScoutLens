import { describe, expect, it } from 'vitest';
import { MatchWindow, WindowDescriptorSchema, alignToTeamMatches } from './windows';

describe('MatchWindow.resolve', () => {
  it('takes the last 5 of 20 matches', () => {
    const w = MatchWindow.resolve('last_5', 20);
    expect(w.size).toBe(5);
    expect(w.toJSON()).toMatchObject({
      start_match: 16,
      end_match: 20,
      matches: 5,
      partial: false,
    });
  });

  it('flags a window as partial when fewer matches exist than requested', () => {
    const w = MatchWindow.resolve('last_10', 4);
    expect(w.size).toBe(4);
    expect(w.partial).toBe(true);
  });

  it('falls back to the season for an unknown preset instead of throwing', () => {
    const w = MatchWindow.resolve('last_fortnight', 12);
    expect(w.preset).toBe('season');
    expect(w.size).toBe(12);
  });

  it('falls back to the season when no preset is given', () => {
    expect(MatchWindow.resolve(undefined, 7).preset).toBe('season');
  });

  it('flags a season in progress as partial when the expected length is known', () => {
    expect(MatchWindow.resolve('season', 20, { seasonMatchesExpected: 38 }).partial).toBe(true);
    expect(MatchWindow.resolve('season', 38, { seasonMatchesExpected: 38 }).partial).toBe(false);
  });

  it('handles a team with no matches without negative indices', () => {
    const w = MatchWindow.resolve('last_5', 0);
    expect(w.size).toBe(0);
    expect(w.toJSON()).toMatchObject({ start_match: 0, end_match: 0, matches: 0 });
  });

  it('produces a descriptor that satisfies its zod schema', () => {
    expect(() =>
      WindowDescriptorSchema.parse(MatchWindow.resolve('last_5', 9).toJSON()),
    ).not.toThrow();
  });
});

describe('MatchWindow.previous (equal-length rule)', () => {
  it('returns an immediately preceding window of identical length', () => {
    const current = MatchWindow.resolve('last_5', 20);
    const prev = current.previous();
    expect(prev.window?.size).toBe(current.size);
    expect(prev.window?.toJSON()).toMatchObject({ start_match: 11, end_match: 15 });
  });

  it('works at exactly 2N matches', () => {
    const prev = MatchWindow.resolve('last_5', 10).previous();
    expect(prev.window?.toJSON()).toMatchObject({ start_match: 1, end_match: 5, matches: 5 });
  });

  it('refuses a shorter predecessor: 9 matches cannot support two 5-match windows', () => {
    const prev = MatchWindow.resolve('last_5', 9).previous();
    expect(prev.window).toBeNull();
    expect(prev.reason).toMatch(/at least 10/);
  });

  it('refuses when the current window is itself partial', () => {
    const prev = MatchWindow.resolve('last_10', 6).previous();
    expect(prev.window).toBeNull();
    expect(prev.reason).toBeTruthy();
  });

  it('gives a full-season window no predecessor, with a reason', () => {
    const prev = MatchWindow.resolve('season', 38).previous();
    expect(prev.window).toBeNull();
    expect(prev.reason).toMatch(/season/);
  });

  it('selects the slice of a match list it covers', () => {
    const matches = Array.from({ length: 12 }, (_, i) => i + 1);
    expect(MatchWindow.resolve('last_5', 12).select(matches)).toEqual([8, 9, 10, 11, 12]);
  });
});

describe('alignToTeamMatches', () => {
  it('keeps matches a player missed as null with a marker, never dropping them', () => {
    const aligned = alignToTeamMatches(
      ['m1', 'm2', 'm3'],
      new Map([
        ['m1', 0.4],
        ['m3', 0],
      ]),
    );
    expect(aligned.map((a) => a.value)).toEqual([0.4, null, 0]);
    expect(aligned.map((a) => a.missed)).toEqual([false, true, false]);
    expect(aligned.map((a) => a.matchNumber)).toEqual([1, 2, 3]);
  });

  it('distinguishes a played zero from a missed match', () => {
    const [a] = alignToTeamMatches(['m1'], new Map([['m1', 0]]));
    expect(a).toMatchObject({ value: 0, missed: false });
  });
});
