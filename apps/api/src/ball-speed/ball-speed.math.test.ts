import { describe, expect, it } from 'vitest';
import { rankSpeeds, type SpeedRow } from './ball-speed.math';

const row = (id: number, figure: number, more: Partial<SpeedRow> = {}): SpeedRow => ({
  comp_season: 'c',
  player_id: id,
  position_group: 'ST',
  runs: 30,
  figure,
  first: figure + 0.1,
  second: figure - 0.1,
  ...more,
});

/** Twenty strikers with figures 1 to 20. */
const POOL = Array.from({ length: 20 }, (_, i) => row(i + 1, i + 1));

describe('rankSpeeds', () => {
  it('ranks mid-rank within the group and says what the rank rests on', () => {
    const speeds = rankSpeeds(POOL, 20);
    expect(speeds.of('c', 1).figure).toEqual({ percentile: 2.5, runs: 30, pool_size: 20 });
    expect(speeds.of('c', 20).figure?.percentile).toBe(97.5);
  });

  it('gives tied players the same percentile', () => {
    const speeds = rankSpeeds([...POOL, row(21, 20)], 20);
    expect(speeds.of('c', 20).figure?.percentile).toBe(speeds.of('c', 21).figure?.percentile);
    expect(speeds.of('c', 21).figure?.percentile).toBeCloseTo((20 / 21) * 100);
  });

  it('measures the score dimension in noise sds: the half-to-half swing over root two', () => {
    const speeds = rankSpeeds(POOL, 20);
    // mean 10.5; every swing is 0.2, so the noise sd is 0.2 / sqrt(2)
    expect(speeds.of('c', 20).scaled).toBeCloseTo(9.5 / (0.2 / Math.SQRT2));
    expect(speeds.of('c', 20).z).toBeCloseTo(9.5 / Math.sqrt(33.25));
    expect(speeds.counts('ST')).toBe(true);
    expect(speeds.counts('CB')).toBe(false);
  });

  it('gives no figure under the carry bar, without a profile, or to a goalkeeper', () => {
    const speeds = rankSpeeds(
      [
        ...POOL,
        row(30, 99, { runs: 19 }),
        row(31, 99, { position_group: null }),
        ...POOL.map((r) => ({ ...r, player_id: r.player_id + 100, position_group: 'GK' as const })),
      ],
      20,
    );
    expect(speeds.of('c', 30)).toMatchObject({ runs: 19, figure: null, scaled: null });
    expect(speeds.of('c', 31)).toMatchObject({ profiled: false, figure: null });
    expect(speeds.of('c', 101).figure).toBeNull();
    expect(speeds.counts('GK')).toBe(false);
    expect(speeds.of('c', 20).figure?.pool_size).toBe(20);
    expect(speeds.of('c', 999)).toMatchObject({ runs: 0, figure: null });
  });

  it('publishes nothing for a pool under the percentile bar', () => {
    const speeds = rankSpeeds(POOL.slice(0, 19), 20);
    expect(speeds.of('c', 1).figure).toBeNull();
    expect(speeds.counts('ST')).toBe(false);
  });
});
