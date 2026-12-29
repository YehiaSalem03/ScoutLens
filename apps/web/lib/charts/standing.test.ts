import { describe, expect, it } from 'vitest';
import { quicknessWords, radarStanding, standing } from './standing';

/** The pipeline's mid-rank percentile. */
const midRank = (behind: number, level: number, pool: number) =>
  ((behind + level / 2) / pool) * 100;

const words = (
  percentile: number,
  { metricId = 'np_goals', figure = 0.3 as number | null, unit = 'per 90' } = {},
) => radarStanding({ metricId, percentile, pool: 67, poolLabel: '67 midfielders', figure, unit });

describe('standing', () => {
  it('names the three places at either end', () => {
    expect([0, 1, 2].map((behind) => words(midRank(behind, 1, 67)))).toEqual([
      'lowest of 67 midfielders',
      '2nd lowest of 67 midfielders',
      '3rd lowest of 67 midfielders',
    ]);
    expect([66, 65, 64].map((behind) => words(midRank(behind, 1, 67)))).toEqual([
      'highest of 67 midfielders',
      '2nd highest of 67 midfielders',
      '3rd highest of 67 midfielders',
    ]);
  });

  it('gives the share he does better than between the ends', () => {
    expect(words(midRank(3, 1, 67))).toBe('better than 4% of 67 midfielders');
    expect(words(midRank(30, 1, 67))).toBe('better than 45% of 67 midfielders');
    expect(words(midRank(63, 1, 67))).toBe('better than 94% of 67 midfielders');
  });

  it('says joint for a tie, of any size at nothing or at 100%', () => {
    expect(words(midRank(1, 2, 67))).toBe('joint 2nd lowest of 67 midfielders');
    expect(words(midRank(0, 15, 67), { figure: 0 })).toBe('joint lowest of 67 midfielders');
    expect(words(midRank(62, 5, 67), { figure: 100, unit: '%' })).toBe(
      'joint highest of 67 midfielders',
    );
    // A figure that can go below nothing: others are lower than his 0.
    expect(words(midRank(20, 1, 67), { figure: 0, metricId: 'shot_placement' })).toBe(
      'better than 30% of 67 midfielders',
    );
  });

  it('keeps the words true where low is good', () => {
    const fouls = { metricId: 'fouls_committed' };
    // The best standing is the lowest figure.
    expect(words(midRank(66, 1, 67), fouls)).toBe('lowest of 67 midfielders');
    expect(words(midRank(0, 1, 67), fouls)).toBe('highest of 67 midfielders');
    expect(words(midRank(30, 1, 67), fouls)).toBe('better than 45% of 67 midfielders');
    expect(words(midRank(57, 10, 67), { ...fouls, figure: 0 })).toBe(
      'joint lowest of 67 midfielders',
    );
  });

  it('speaks of quickness for speed on the ball', () => {
    expect(words(midRank(66, 1, 67), { metricId: 'speed_on_ball', figure: null })).toBe(
      'quickest of 67 midfielders',
    );
    expect(words(midRank(30, 1, 67), { metricId: 'speed_on_ball', figure: null })).toBe(
      'quicker than 45% of 67 midfielders',
    );
    expect(quicknessWords(midRank(30, 1, 31), 31, '31 strikers')).toBe(
      'quicker than 97% of 31 strikers',
    );
    expect(quicknessWords(midRank(0, 1, 31), 31, '31 strikers')).toBe('slowest of 31 strikers');
  });

  it('holds in a pool too small for two ends', () => {
    expect(standing(midRank(1, 1, 4), 4)).toMatchObject({ end: 'low', place: 2 });
    expect(standing(midRank(3, 1, 4), 4)).toMatchObject({ end: 'high', place: 1 });
  });
});
