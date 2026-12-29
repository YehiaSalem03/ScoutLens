import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMP, PLAYERS } from './cast';
import { buildScript, publicSite } from './script';

const api = vi.hoisted(() => ({
  fetchPlayerHeader: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchPlayerReport: vi.fn(),
  fetchSimilar: vi.fn(),
  fetchMatchMoments: vi.fn(),
  fetchMeta: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

// Made-up figures: the real ones are only ever read from the data.
const percentile = (metric_id: string, value: number) => ({
  rating_group: 'MID6',
  metric_id,
  percentile: value,
});
const rating = {
  id: 'rating',
  kpis: [{ rating_group: 'MID6', score: 70.6, rank: 3, pool_size: 30, pool_label: '30 holders' }],
  rows: [
    { rating_group: 'MID8', metric_id: 'interceptions', percentile: 5 },
    percentile('interceptions', 91.4),
    percentile('ball_recoveries', 81.6),
  ],
};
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
const newcomers = [
  [PLAYERS.gueye, 'Ned Newman', 0.701],
  [PLAYERS.coquelin, 'Cal Cole', 0.5],
  [PLAYERS.kirchhoff, 'Kit Kerr', 0.6],
] as const;

beforeEach(() => {
  api.fetchPlayerHeader.mockImplementation((id: number) =>
    Promise.resolve({
      player_id: id,
      name:
        id === PLAYERS.kante ? 'Ola Holder' : newcomers.find(([newcomer]) => newcomer === id)![1],
      nickname: null,
      team_name: 'Town',
      minutes: 1234.4,
    }),
  );
  api.fetchPlayerDashboard.mockResolvedValue({ charts: [rating] });
  api.fetchPlayerReport.mockResolvedValue({
    summary: {
      points: [
        {
          id: 'stands_out',
          text: 'Wins the ball (90th percentile, likely 80 to 95). Runs (70th).',
        },
        { id: 'worry', text: 'Rarely shoots (3rd percentile).' },
        { id: 'certainty', text: 'Fair. 900 minutes is enough for a rank.' },
      ],
    },
  });
  api.fetchSimilar.mockResolvedValue({
    results: newcomers.map(([player_id, name, score]) => ({ player_id, name, score })),
  });
  api.fetchMatchMoments.mockResolvedValue(moments);
  api.fetchMeta.mockResolvedValue({
    competitions: [
      { comp_season: COMP, matches_ingested: 40 },
      { comp_season: '9_9', matches_ingested: 5 },
    ],
    age_coverage: { players: 123 },
  });
});

describe('buildScript', () => {
  const ids = ['target', 'move', 'pick', 'compare', 'desk', 'report', 'finish'];

  it('goes from the player to the move, the pick and on to full time', async () => {
    const script = await buildScript('scout');
    expect(script?.stops.map((s) => s.id)).toEqual(ids);
    expect(script?.stops[0]?.facts).toEqual({
      name: 'Holder',
      interceptions: 91,
      recoveries: 82,
      pool: '30 holders',
      real: 'kanteToChelsea',
    });
    expect(script?.stops[1]).toMatchObject({ act: 'guess', press: 'play-move' });
    expect(script?.stops[1]?.facts).toEqual({
      winner: 'Winner',
      loser: 'Lee Loser',
      scorer: 'Scorer',
      seconds: 9,
      xg: 7,
    });
    expect(script?.stops[2]?.href).toBe(script?.stops[1]?.href);
  });

  it('offers three players, each with the stops about him', async () => {
    const script = await buildScript('scout');
    expect(script?.candidates?.map((c) => [c.key, c.name])).toEqual([
      ['A', 'Ned Newman'],
      ['B', 'Cal Cole'],
      ['C', 'Kit Kerr'],
    ]);
    const second = script!.candidates![1]!;
    expect(second.verdict).toEqual({
      likes: 'Wins the ball.',
      warns: 'Rarely shoots.',
      sure: 'Fair. 900 minutes is enough for a rank.',
    });
    expect(second.figures.map((f) => f.value)).toEqual([
      '50%',
      '71',
      '3rd of 30',
      '91st',
      '82nd',
      '1,234',
    ]);
    expect(second.stops.map((s) => s.id)).toEqual(ids.slice(3));
    expect(second.stops[0]).toMatchObject({
      press: `compare-${PLAYERS.coquelin}`,
      lands: '/compare',
      facts: { pick: 'Cal Cole', similarity: 50 },
    });
  });

  it('says how much the season holds, and goes without when it cannot be read', async () => {
    expect((await buildScript('scout'))?.season).toEqual({ matches: 40, players: 123 });
    api.fetchMeta.mockRejectedValue(new Error('down'));
    const script = await buildScript('scout');
    expect(script?.season).toBeUndefined();
    expect(script?.stops).toHaveLength(ids.length);
  });

  it('drops the move when the match has no replay, and picks on the profile', async () => {
    api.fetchMatchMoments.mockResolvedValue(null);
    const script = await buildScript('scout');
    expect(script?.stops.map((s) => s.id)).toEqual(ids.filter((id) => id !== 'move'));
    expect(script?.stops[1]?.href).toBe(script?.stops[0]?.href);
  });

  it.each([
    ['the player', () => api.fetchPlayerHeader.mockResolvedValue(null)],
    ['his rating', () => api.fetchPlayerDashboard.mockResolvedValue({ charts: [] })],
    ['the replacements', () => api.fetchSimilar.mockResolvedValue({ results: [] })],
    ['their reports', () => api.fetchPlayerReport.mockResolvedValue(null)],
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

describe('publicSite', () => {
  it('is the site’s origin only when others can open it', () => {
    expect(publicSite('https://scoutlens.example/')).toBe('https://scoutlens.example');
    for (const value of [undefined, '', 'http://scoutlens.example', 'https://localhost:3000'])
      expect(publicSite(value)).toBeUndefined();
  });
});
