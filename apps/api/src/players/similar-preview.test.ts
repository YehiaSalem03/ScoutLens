import { describe, expect, it } from 'vitest';
import type { SimilarResult } from '../similarity/similarity.schemas';
import type { PlayerCtx } from './context';
import { buildSimilarPreview } from './similar-preview';

function row(id: number, score: number): SimilarResult['results'][number] {
  return {
    player_id: id,
    name: `Player ${id}`,
    nickname: id === 2 ? 'Nick' : null,
    comp_season: '2/27',
    competition_name: 'Premier League',
    team_id: 1,
    team_name: 'Team',
    position_group: 'ST',
    role_id: null,
    role_label: null,
    age_at_start: 24,
    minutes: 1800,
    score,
    shared_strengths: [],
    biggest_difference: null,
  };
}

function ctxWith(result: Partial<SimilarResult>, asked: number[] = []): PlayerCtx {
  const full: SimilarResult = {
    player_id: 1,
    name: 'X',
    nickname: null,
    comp_season: '2/27',
    position_group: 'ST',
    role_id: null,
    role_label: null,
    available: true,
    reason: null,
    method: 'weighted_cosine',
    dimensions: 12,
    pool_size: 80,
    filters: {
      max_age: null,
      max_minutes: null,
      limit: 5,
      other_comps_only: { requested: false, available: false, applied: false, reason: null },
    },
    results: [],
    caveats: [],
    ...result,
  };
  return {
    db: {
      async all() {
        return [];
      },
    },
    playerId: 1,
    name: 'X',
    compSeason: '2/27',
    positionGroup: 'ST',
    minutes: 900,
    metrics: async () => [],
    estimates: async () => [],
    ratings: async () => [],
    teamMatches: async () => [],
    ballSpeed: async () => ({ runs: 0, profiled: false, figure: null, z: null, scaled: null }),
    similar: async (limit) => {
      asked.push(limit);
      return full;
    },
  };
}

describe('similar preview card', () => {
  it('shows the engine top 5 as rows with a percentage score', async () => {
    const asked: number[] = [];
    const results = [0.93, 0.9, 0.88, 0.8, 0.71].map((s, i) => row(i + 2, s));
    const card = (await buildSimilarPreview(ctxWith({ results }, asked))).toCard();
    expect(asked).toEqual([5]);
    expect(card.has_data).toBe(true);
    expect(card.rows).toHaveLength(5);
    expect(card.rows[0]).toMatchObject({
      player_id: 2,
      name: 'Player 2',
      nickname: 'Nick',
      similarity: '93%',
    });
    expect(card.empty_reason).toBeNull();
  });

  it('counts speed on the ball apart from the per-90 metrics', async () => {
    const card = (
      await buildSimilarPreview(
        ctxWith({ results: [row(2, 0.9)], dimensions: 13, speed_counted: true }),
      )
    ).toCard();
    expect(card.caveats).toEqual([
      'Compared against 80 players on 12 per-90 metrics and speed on the ball.',
    ]);
  });

  it('states the engine reason when the player has no similarity profile', async () => {
    const card = (
      await buildSimilarPreview(ctxWith({ available: false, reason: 'Too few minutes.' }))
    ).toCard();
    expect(card.has_data).toBe(false);
    expect(card.empty_reason).toBe('Too few minutes.');
  });
});
