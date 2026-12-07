import { metricById } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import { commonMetrics, leaderOf, type ComparedPlayer } from './compare.cards';

const player = (group: ComparedPlayer['positionGroup']): ComparedPlayer => ({
  playerId: 1,
  name: 'P',
  teamName: null,
  compSeason: 'c',
  positionGroup: group,
  minutes: 1000,
  metrics: new Map(),
});

describe('leaderOf', () => {
  const v = (a: number | null, b: number | null) => [
    { player_id: 1, value: a },
    { player_id: 2, value: b },
  ];
  it('picks the higher figure for higher_better and the lower for lower_better', () => {
    expect(leaderOf(metricById('np_goals')!, v(0.4, 0.6))).toBe(2);
    expect(leaderOf(metricById('fouls_committed')!, v(1.2, 0.8))).toBe(2);
  });
  it('names no leader for a neutral metric, a tie, or a missing value', () => {
    expect(leaderOf(metricById('clearances')!, v(3, 1))).toBeNull();
    expect(leaderOf(metricById('np_goals')!, v(0.4, 0.4))).toBeNull();
    expect(leaderOf(metricById('np_goals')!, v(0.4, null))).toBeNull();
  });
});

describe('commonMetrics', () => {
  it('is the metrics every group is ranked on, key metrics of the first player first', () => {
    const st = commonMetrics([player('ST'), player('ST')]).map((m) => m.id);
    expect(st.slice(0, 4)).toEqual(['np_goals', 'np_shots', 'npxg', 'xa']);
    const mixed = commonMetrics([player('ST'), player('CB')]).map((m) => m.id);
    expect(mixed).toContain('progressive_carries');
    expect(mixed).not.toContain('np_goals');
  });
  it('is empty when a player has no position group', () => {
    expect(commonMetrics([player('ST'), player(null)])).toEqual([]);
  });
});
