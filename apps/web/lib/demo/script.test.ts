import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMP, MEETINGS, MOMENTS, PLAYERS, RUN_UP } from './cast';
import { buildScript, publicSite } from './script';

const api = vi.hoisted(() => ({
  fetchPlayerHeader: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchPlayerReport: vi.fn(),
  fetchSimilar: vi.fn(),
  fetchMatchMoments: vi.fn(),
  fetchMeta: vi.fn(),
  fetchMatch: vi.fn(),
  fetchMatchStats: vi.fn(),
  fetchPlayerSearch: vi.fn(),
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

const asRow = (player_id: number) => ({ player_id });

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
  // The league, its central midfielders, the young ones, and the four the last filter leaves.
  api.fetchPlayerSearch.mockImplementation((q: { pos?: string; ageMax?: number; min?: string }) =>
    Promise.resolve(
      q.min
        ? { total: 4, items: [PLAYERS.kante, ...newcomers.map(([id]) => id)].map(asRow) }
        : { total: q.ageMax ? 9 : q.pos ? 20 : 300, items: [] },
    ),
  );
  api.fetchMatch.mockImplementation((id: number) =>
    Promise.resolve({
      match_date: '2015-09-05',
      replay_enabled: true,
      home: { name: 'Town' },
      away: { name: 'City' },
      home_score: 2,
      away_score: 1,
      lineups: {
        home: [{ player_id: PLAYERS.kante, started: true }],
        away: newcomers.map(([player_id]) => ({ player_id, started: true })),
      },
      match_id: id,
    }),
  );
  api.fetchMatchMoments.mockImplementation((match: number) => {
    const meeting = Object.values(MEETINGS).find((m) => m.match === match);
    return Promise.resolve(meeting ? { moments: [{ id: meeting.goal, goal: true }] } : moments);
  });
  api.fetchMatchStats.mockResolvedValue({
    players: [PLAYERS.kante, ...newcomers.map(([id]) => id)].map((player_id) => ({
      player_id,
      minutes: player_id === PLAYERS.kante ? 93.6 : 63,
      rating: player_id === PLAYERS.kante ? 6.4 : 7.25,
      tackles_interceptions: 5,
      aerials_won: 2,
      pass_pct: 87.6,
      progressive_passes: 4,
      counterpressures: 3,
    })),
  });
  api.fetchMeta.mockResolvedValue({
    competitions: [
      { comp_season: COMP, matches_ingested: 40 },
      { comp_season: '9_9', matches_ingested: 5 },
    ],
    age_coverage: { players: 123 },
  });
});

describe('buildScript', () => {
  const ids = [
    'target',
    'where',
    'move',
    'shortlist',
    'pick',
    'compare',
    'met',
    'desk',
    'report',
    'finish',
  ];
  const stop = async (id: string) => {
    const script = await buildScript('scout');
    // The second player's stops first: the route itself carries the first one's.
    return [...script!.candidates![1]!.stops, ...script!.stops].find((s) => s.id === id);
  };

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
    expect(script?.stops[2]).toMatchObject({ act: 'guess', press: 'play-move' });
    expect(script?.stops[2]?.facts).toEqual({
      winner: 'Winner',
      loser: 'Lee Loser',
      scorer: 'Scorer',
      seconds: 9,
      xg: 7,
    });
    // The shortlist and the pick are in the card, over the move's page.
    expect(script?.stops[3]?.href).toBe(script?.stops[2]?.href);
    expect(script?.stops[4]?.href).toBe(script?.stops[2]?.href);
    // About five and a half minutes.
    expect(script?.stops.reduce((sum, s) => sum + s.seconds, 0)).toBe(330);
  });

  it('counts the league down to the four, and drops the board when others are left', async () => {
    expect((await stop('shortlist'))?.facts).toMatchObject({
      total: 300,
      mids: 20,
      young: 9,
      left: 4,
      search: `/?comp=${COMP}&pos=DM_CM&minMinutes=900&ageMax=26&min=interceptions:80,ball_recoveries:80`,
    });
    api.fetchPlayerSearch.mockResolvedValue({ total: 5, items: [] });
    expect(await stop('shortlist')).toBeUndefined();
    expect(await stop('pick')).toBeDefined();
  });

  it('sets the two against each other on the day they met', async () => {
    const { match, goal } = MEETINGS[PLAYERS.coquelin]!;
    expect(await stop('met')).toMatchObject({
      act: 'met',
      // Behind the card, the match ready to play from shortly before a goal.
      href: `/matches/${match}/replay?follow=${PLAYERS.kante},${PLAYERS.coquelin}&speed=5&at=${goal - RUN_UP}`,
      facts: { date: '5 September 2015', home: 'Town', away: 'City', homeScore: 2, awayScore: 1 },
      duel: {
        pick: {
          name: 'Cal Cole',
          team: 'City',
          minutes: 63,
          figures: {
            rating: 7.25,
            defensive: 5,
            headers: 2,
            passPct: 88,
            progressive: 4,
            counterpressures: 3,
          },
        },
        target: { name: 'Holder', team: 'Town', minutes: 94 },
      },
    });
    api.fetchMatchStats.mockResolvedValue({ players: [] });
    expect(await stop('met')).toBeUndefined();
    api.fetchMatch.mockResolvedValue(null);
    expect(await stop('met')).toBeUndefined();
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
    expect(second.stops.map((s) => s.id)).toEqual(ids.slice(5));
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
    const meetings = api.fetchMatchMoments.getMockImplementation()!;
    api.fetchMatchMoments.mockImplementation((match: number) =>
      match === MOMENTS.interception.match ? Promise.resolve(null) : meetings(match),
    );
    const script = await buildScript('scout');
    expect(script?.stops.map((s) => s.id)).toEqual(ids.filter((id) => id !== 'move'));
    expect(script?.stops.find((s) => s.id === 'pick')?.href).toBe(script?.stops[0]?.href);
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
