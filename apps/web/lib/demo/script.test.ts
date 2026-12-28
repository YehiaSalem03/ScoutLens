import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYERS } from './cast';
import { buildScript } from './script';

const api = vi.hoisted(() => ({
  fetchPlayerHeader: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchSimilar: vi.fn(),
  fetchMatchMoments: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

// Made-up figures: the real ones are only ever read from the data.
const percentile = (metric_id: string, value: number) => ({
  metric_id,
  percentile: value,
  pool_label: '30 midfielders',
});
const moments = {
  moments: [
    {
      id: 2118,
      xg: 0.074,
      seconds: 8.6,
      player: { player_id: 2, name: 'Sam Scorer' },
      start: { lost_by: { player: { player_id: 3, name: 'Lee Loser' } } },
      steps: [{ player: { player_id: 1, name: 'Will Winner' } }],
    },
  ],
};

beforeEach(() => {
  api.fetchPlayerHeader.mockResolvedValue({
    player_id: PLAYERS.kante,
    name: 'Ola Holder',
    nickname: null,
  });
  api.fetchPlayerDashboard.mockResolvedValue({
    charts: [
      {
        rows: [percentile('interceptions', 91.4), percentile('ball_recoveries', 81.6)],
      },
    ],
  });
  api.fetchSimilar.mockResolvedValue({
    results: [{ player_id: PLAYERS.gueye, name: 'Ned Newman', nickname: null, score: 0.701 }],
  });
  api.fetchMatchMoments.mockResolvedValue(moments);
});

describe('buildScript', () => {
  it('goes from the player to the move, the comparison, the question and the report', async () => {
    const script = await buildScript('scout');
    expect(script?.stops.map((s) => s.id)).toEqual(['target', 'move', 'compare', 'desk', 'report']);
    expect(script?.stops[0]?.facts).toEqual({
      name: 'Holder',
      interceptions: 91,
      recoveries: 82,
      pool: '30 midfielders',
    });
    expect(script?.stops[1]?.facts).toEqual({
      winner: 'Winner',
      loser: 'Lee Loser',
      scorer: 'Scorer',
      seconds: 9,
      xg: 7,
    });
    expect(script?.stops[2]).toMatchObject({
      press: `compare-${PLAYERS.gueye}`,
      lands: '/compare',
      facts: { pick: 'Ned Newman', similarity: 70 },
    });
  });

  it('drops the move when the match has no replay', async () => {
    api.fetchMatchMoments.mockResolvedValue(null);
    const script = await buildScript('scout');
    expect(script?.stops.map((s) => s.id)).toEqual(['target', 'compare', 'desk', 'report']);
  });

  it.each([
    ['the player', () => api.fetchPlayerHeader.mockResolvedValue(null)],
    ['his percentiles', () => api.fetchPlayerDashboard.mockResolvedValue({ charts: [] })],
    ['the replacement', () => api.fetchSimilar.mockResolvedValue({ results: [] })],
    ['the API', () => api.fetchSimilar.mockRejectedValue(new Error('down'))],
  ])('has no route without %s', async (_, lose) => {
    lose();
    expect(await buildScript('scout')).toBeNull();
  });

  it('builds no other route yet', async () => {
    expect(await buildScript('analyst')).toBeNull();
    expect(await buildScript('fan')).toBeNull();
  });
});
