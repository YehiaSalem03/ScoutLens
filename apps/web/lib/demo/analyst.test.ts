import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoStrings as S } from '@/lib/strings-demo';
import { MARKS, MOMENTS } from './cast';
import { buildScript } from './script';

const api = vi.hoisted(() => ({
  fetchTeamHeader: vi.fn(),
  fetchTeamDashboard: vi.fn(),
  fetchCompare: vi.fn(),
  fetchPlayerHeader: vi.fn(),
  fetchPlayerSearch: vi.fn(),
  fetchMatch: vi.fn(),
  fetchMatchMoments: vi.fn(),
  fetchMatchStats: vi.fn(),
  fetchMeta: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

// Made-up figures: the real ones are only ever read from the data.
const [first, second, third] = MARKS;

const header = {
  name: 'Town',
  glance: {
    losses: 4,
    gf: 50,
    ga: 30,
    xg_against: 41.23,
    top_scorer: { player_id: first!.playerId, value: 17 },
    top_creator: { player_id: second!.playerId, value: 9 },
  },
};

/** The team's cards, with the ranks a test wants to change. */
const dashboard = (ranks: Record<string, number> = {}) => ({
  charts: [
    { id: 'points_left', kpis: [{ pts: 70, xpts: 55.4, rank_xpts: 6 }], rows: [] },
    {
      id: 'team_style',
      kpis: [{ total_xg: 40 }],
      rows: ['directness', 'field_tilt', 'ppda'].map((metric_id) => ({
        metric_id,
        rank: ranks[metric_id] ?? { directness: 2, field_tilt: 17, ppda: 14 }[metric_id],
      })),
    },
    {
      id: 'weak_positions',
      kpis: [],
      rows: [
        { position_group: 'ST', weighted_percentile: 66 },
        { position_group: 'CB', weighted_percentile: 39.6 },
      ],
    },
    {
      id: 'set_pieces',
      kpis: [{ id: 'set_pieces_against', of: 20 }],
      rows: [
        {
          side: 'against',
          origin: 'corner',
          rank_xg: ranks['corner'] ?? 19,
          rank_xg_lo: 11,
          rank_xg_hi: 20,
          shots: 80,
          goals: 6,
          restarts: 200,
        },
      ],
    },
  ],
});

const moment = (id: number) => ({
  id,
  goal: true,
  team_id: 1,
  minute: 46,
  seconds: 10.4,
  metres_gained: 60.2,
  passes: 2,
  player: { id: 1, name: 'Sam Scorer' },
  steps: [{ player: { id: 2, name: 'Fred First' } }],
});

const teamStats = (xg: number) => ({
  possession_pct: 50.4,
  shots: 10,
  xg,
  corners: 4,
  pass_pct: 70.2,
  tackles_interceptions: 21,
  red_cards: 0,
});

beforeEach(() => {
  api.fetchTeamHeader.mockResolvedValue(header);
  api.fetchTeamDashboard.mockResolvedValue(dashboard());
  api.fetchCompare.mockResolvedValue({
    charts: [
      {
        id: 'metric_table',
        rows: ['key_passes', 'xt_added', 'speed_on_ball'].map((metric_id) => ({
          metric_id,
          values: MARKS.map((m, i) => ({
            player_id: m.playerId,
            total: 20 + i,
            percentile: 80 + i,
          })),
        })),
      },
    ],
  });
  api.fetchPlayerHeader.mockImplementation((id: number) =>
    Promise.resolve({ name: `Man ${MARKS.find((m) => m.playerId === id)?.key}` }),
  );
  api.fetchPlayerSearch.mockImplementation(({ pageSize }: { pageSize: number }) =>
    Promise.resolve({
      items: (pageSize === 1 ? [third!] : MARKS).map((m) => ({
        player_id: m.playerId,
        sort_metric: { total: 10 },
      })),
    }),
  );
  api.fetchMatch.mockResolvedValue({
    replay_enabled: true,
    match_date: '2016-01-02',
    home: { team_id: 1, name: 'City' },
    away: { team_id: 2, name: 'Town' },
    home_score: 2,
    away_score: 1,
  });
  api.fetchMatchMoments.mockImplementation((match: number) =>
    Promise.resolve({
      moments: Object.values(MOMENTS)
        .filter((m) => m.match === match)
        .map((m) => moment(m.moment)),
    }),
  );
  api.fetchMatchStats.mockResolvedValue({ teams: { home: teamStats(2.5), away: teamStats(0.9) } });
  api.fetchMeta.mockResolvedValue(null);
});

const build = () => buildScript('analyst');

describe('the analyst’s route', () => {
  it('runs ten stops in under its five and three quarter minutes', async () => {
    const script = await build();
    expect(script!.stops.map((s) => s.id)).toEqual([
      'points',
      'style',
      'weapon',
      'mark',
      'plan',
      'corners',
      'proof',
      'how',
      'ask',
      'gameplan',
    ]);
    const seconds = script!.stops.reduce((sum, s) => sum + s.seconds, 0);
    expect(seconds).toBeGreaterThanOrEqual(300);
    expect(seconds).toBeLessThanOrEqual(345);
  });

  it('reads the points guess, the three men and the three plans from the data', async () => {
    const script = await build();
    expect(script!.stops[0]!.slider).toEqual({ min: 20, max: 99, start: 70, answer: 55 });
    expect(script!.marks!.map((m) => m.claim)).toEqual([
      { kind: 'scorer', value: 17, of: 50 },
      { kind: 'creator', value: 9 },
      { kind: 'winner', value: 10 },
    ]);
    expect(script!.marks![0]!.figures.share).toBe(25);
    expect(script!.plans!.map((p) => [p.id, p.strongest ?? false])).toEqual([
      ['press', false],
      ['backs', false],
      ['corners', true],
    ]);
    expect(script!.plans![1]!.facts).toEqual({ backs: 40, ga: 30, xga: 41.2 });
  });

  it('warns that a corner can be broken from, or how few went in when that goal is missing', async () => {
    const warning = async () => S.plans.corners.warns((await build())!.plans![2]!.facts);
    expect(await warning()).toMatch(/^Leave men back: .+ scored \d+ seconds after a \w+ corner\.$/);
    const { match } = MOMENTS.vardyAgainstUnited;
    const moments = api.fetchMatchMoments.getMockImplementation()!;
    api.fetchMatchMoments.mockImplementation((id: number) =>
      id === match ? Promise.reject(new Error('down')) : moments(id),
    );
    expect(await warning()).toMatch(
      /^Chances are not goals: only \d+ of those \d+ shots went in\.$/,
    );
  });

  it('has words for every stop and plan, with no figure missing', async () => {
    const script = await build();
    const said = [
      ...script!.stops.map((s) => S.stop({ id: s.id, facts: { ...s.facts, plan: 'Corners' } })),
      ...script!.plans!.map((p) => {
        const words = S.plans[p.id];
        return [words.likes(p.facts), words.warns(p.facts), words.sure(p.facts)];
      }),
    ];
    expect(JSON.stringify(said)).not.toMatch(/undefined|NaN/);
  });

  it.each([
    ['they keep the ball', { field_tilt: 3 }],
    ['they press', { ppda: 2 }],
    ['they are not direct', { directness: 12 }],
    ['they defend corners well', { corner: 4 }],
  ])('is not offered once %s', async (_, ranks) => {
    api.fetchTeamDashboard.mockResolvedValue(dashboard(ranks));
    expect(await build()).toBeNull();
  });

  it('is not offered when a figure cannot be read', async () => {
    api.fetchCompare.mockRejectedValue(new Error('down'));
    expect(await build()).toBeNull();
  });

  it('drops the goals and the match when their replays are not there', async () => {
    api.fetchMatch.mockResolvedValue({ replay_enabled: false });
    const script = await build();
    expect(script!.stops.map((s) => s.id)).not.toEqual(
      expect.arrayContaining(['weapon', 'proof', 'how']),
    );
    expect(script!.stops).toHaveLength(7);
  });
});
