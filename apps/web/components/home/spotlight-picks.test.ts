import { describe, expect, it } from 'vitest';
import { makeRow } from '@/test/factories';
import { pickSpotlight } from './spotlight-picks';

const withGoals = (id: number, name: string, total: number | null) =>
  makeRow(id, name, {
    key_metrics: [
      {
        metric_id: 'np_goals',
        label: 'Non-penalty goals',
        unit: '',
        kind: 'per90',
        polarity: 'higher_better',
        total,
        per90: 0.5,
        percentile: 99,
      },
    ],
  });

describe('pickSpotlight', () => {
  it('orders by the goals each row carries and keeps the top three', () => {
    const picked = pickSpotlight([
      withGoals(1, 'A', 9),
      withGoals(2, 'B', 22),
      withGoals(3, 'C', 13),
      withGoals(4, 'D', 11),
    ]);
    expect(picked.map((p) => p.row.name)).toEqual(['B', 'C', 'D']);
    expect(picked[0]?.goals).toBe(22);
  });

  it('lists a player once and puts rows without the figure behind those that have it', () => {
    const picked = pickSpotlight([
      makeRow(5, 'No figure'),
      withGoals(1, 'A', 9),
      withGoals(1, 'A again', 12),
    ]);
    expect(picked.map((p) => p.row.name)).toEqual(['A', 'No figure']);
    expect(picked[1]?.goals).toBeNull();
  });
});
