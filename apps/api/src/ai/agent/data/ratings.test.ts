import { describe, expect, it } from 'vitest';
import { annotate } from '../../grounding/cites';
import { FactRegistry } from '../../grounding/facts';
import { ratingEntry } from './ratings';

const read = (data: Record<string, unknown>) => {
  const registry = new FactRegistry();
  return { out: JSON.parse(annotate({ data }, registry)), registry };
};
const row = { rank: 4, pool_size: 36, is_primary: true, defending: null, on_ball: null };

describe('ratingEntry', () => {
  it('words a score out of 100 and a rank out of its pool', () => {
    const { out, registry } = read(
      ratingEntry('Alan Testman', { ...row, rating_group: 'MID6', score: 76.6 }),
    );
    expect(out).toEqual({
      group: 'holding midfielder (6)',
      rating: '77 out of 100 [f1]',
      rank: '4th [f2] of 36 holding midfielders (elite)',
    });
    expect(registry.get('f1')).toMatchObject({ value: 76.6, unit: 'rating out of 100' });
    expect(registry.get('f2')).toMatchObject({
      unit: 'rank',
      band: 'excellent',
      evidence: { field: 'Alan Testman rating, rank of 36 holding midfielders' },
    });
  });

  it('gives a centre-back both parts, and a group not their own a would-be rank', () => {
    const back = read(
      ratingEntry('Alan Testman', {
        ...row,
        rating_group: 'CB',
        score: 60,
        defending: 65,
        on_ball: 40,
      }),
    );
    expect(back.out).toMatchObject({ defending: '65 out of 100 [f3]' });
    expect(back.out['on the ball']).toBe('40 out of 100 [f4]');
    const other = read(
      ratingEntry('Alan Testman', { ...row, rating_group: 'MID8', score: 55, is_primary: false }),
    );
    expect(other.registry.get('f2')).toMatchObject({
      unit: 'would rank',
      evidence: {
        field: 'Alan Testman rating, would rank, rank of 36 box-to-box or playmaker midfielders',
      },
    });
  });
});
