import { TUNABLES } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { matchRating, type RatingInput } from './rating';

const quiet: RatingInput = {
  position_group: 'ST',
  minutes: 90,
  goals: 0,
  xg: 0,
  assists: 0,
  xa: 0,
  xt: 0,
  tackles_interceptions: 0,
  turnovers: 0,
  yellow_cards: 0,
  red_cards: 0,
};
const sum = (parts: { value: number }[]) =>
  Math.round(parts.reduce((s, p) => s + p.value, 0) * 100) / 100;

describe('matchRating', () => {
  it('gives no rating under the minimum minutes', () => {
    const r = matchRating({
      ...quiet,
      minutes: TUNABLES.match.rating.minMinutes.value - 1,
      goals: 2,
    });
    expect(r).toEqual({ rating: null, rating_parts: [] });
  });

  it('rates a quiet game at the starting point', () => {
    const r = matchRating(quiet);
    expect(r.rating).toBe(6);
    expect(r.rating_parts).toEqual([{ label: 'Starting point', value: 6 }]);
  });

  it('rates exactly the minimum minutes', () => {
    expect(matchRating({ ...quiet, minutes: 10 }).rating).toBe(6);
  });

  it('builds the rating from its parts, which add up to it', () => {
    const r = matchRating({
      ...quiet,
      goals: 1,
      xg: 0.6,
      assists: 1,
      xa: 0.4,
      xt: 0.12,
      tackles_interceptions: 3,
      turnovers: 4,
      yellow_cards: 1,
    });
    expect(r.rating).not.toBeNull();
    expect(sum(r.rating_parts)).toBe(r.rating);
    expect(r.rating_parts.map((p) => p.label)).toContain('Yellow cards');
    expect(r.rating_parts.find((p) => p.label === 'Goals')?.value).toBe(1);
  });

  it('clamps to the range and says so in a part', () => {
    const high = matchRating({ ...quiet, goals: 6, xg: 4, assists: 3, xa: 2 });
    expect(high.rating).toBe(10);
    expect(sum(high.rating_parts)).toBe(10);
    expect(high.rating_parts.at(-1)?.value).toBeLessThan(0);

    const low = matchRating({ ...quiet, red_cards: 3, turnovers: 30, yellow_cards: 4 });
    expect(low.rating).toBe(3);
    expect(sum(low.rating_parts)).toBe(3);
    expect(low.rating_parts.at(-1)?.value).toBeGreaterThan(0);
  });

  it('weights position groups differently', () => {
    const work = { tackles_interceptions: 5 };
    const cb = matchRating({ ...quiet, position_group: 'CB', ...work }).rating ?? 0;
    const st = matchRating({ ...quiet, position_group: 'ST', ...work }).rating ?? 0;
    expect(cb).toBeGreaterThan(st);
    const goal = { goals: 1, xg: 0.5 };
    expect(matchRating({ ...quiet, position_group: 'ST', ...goal }).rating ?? 0).toBeLessThan(
      matchRating({ ...quiet, position_group: 'CB', ...goal }).rating ?? 0,
    );
  });

  it('uses a midfield weighting when the position group is unknown', () => {
    const base = { ...quiet, tackles_interceptions: 4 };
    expect(matchRating({ ...base, position_group: null }).rating).toBe(
      matchRating({ ...base, position_group: 'DM_CM' }).rating,
    );
  });
});
