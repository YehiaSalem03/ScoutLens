import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clubCard } from './club';

const api = vi.hoisted(() => ({
  fetchLeagueTable: vi.fn(),
  fetchPlayerSearch: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchHardestGoal: vi.fn(),
  fetchTeamHeader: vi.fn(),
  fetchMeta: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

// Made-up figures: the real ones are only ever read from the data.
const table = {
  rows: [
    { rank: 1, team_id: 1, name: 'City', pts: 80, xpts: 79 },
    { rank: 2, team_id: 2, name: 'Town', pts: 70, xpts: 55.4 },
    { rank: 3, team_id: 3, name: 'Rovers', pts: 40, xpts: 50 },
  ],
};
const player = (player_id: number, name: string, team_id: number, position_group = 'DM_CM') => ({
  player_id,
  name,
  nickname: null,
  team_id,
  position_group,
});
/** Two pages: the club's players are spread over both. */
const pages = [
  [player(10, 'Al Able', 2), player(11, 'Bo Other', 1), player(12, 'Gil Gloves', 2, 'GK')],
  [player(13, 'Cy Quick', 2, 'ST')],
];
const dashboard = (change: { score?: number; percentile?: number; pool?: string }) => ({
  charts: [
    {
      id: 'rating',
      kpis:
        change.score === undefined
          ? []
          : [
              { is_primary: false, score: 99, rank: 1, pool_label: '30 others' },
              { is_primary: true, score: change.score, rank: 4, pool_label: '30 holders' },
            ],
      rows: [],
    },
    {
      id: 'speed_on_ball',
      kpis: [],
      rows:
        change.percentile === undefined
          ? []
          : [{ percentile: change.percentile, runs: 60, pool_label: change.pool }],
    },
  ],
});
const goal = {
  match_id: 500,
  moment_id: 77,
  match_date: '2016-02-06',
  minute: 12,
  xg: 0.021,
  player: { player_id: 13, name: 'Cy Quick' },
  opponent: { team_id: 1, name: 'City' },
  replay_enabled: true,
};

beforeEach(() => {
  api.fetchLeagueTable.mockResolvedValue(table);
  api.fetchPlayerSearch.mockImplementation(({ page }: { page: number }) =>
    Promise.resolve({ items: pages[page - 1], total: 60, page, page_size: 50 }),
  );
  api.fetchPlayerDashboard.mockReset();
  api.fetchPlayerDashboard.mockImplementation((id: number) =>
    Promise.resolve(
      id === 10
        ? dashboard({ score: 71.4, percentile: 40, pool: '80 midfielders' })
        : dashboard({ percentile: 96.6, pool: '50 strikers' }),
    ),
  );
  api.fetchHardestGoal.mockResolvedValue(goal);
  api.fetchTeamHeader.mockResolvedValue({
    glance: { top_scorer: { player_id: 13, name: 'Cy Quick', nickname: null, value: 19 } },
  });
});

describe('clubCard', () => {
  it('reads the place, the points beside their worth, two players and a goal', async () => {
    expect(await clubCard(2)).toEqual({
      teamId: 2,
      name: 'Town',
      place: 2,
      of: 3,
      points: 70,
      over: 15,
      overRank: 1,
      scorer: { playerId: 13, name: 'Cy Quick', goals: 19 },
      best: { playerId: 10, name: 'Al Able', score: 71, rank: 4, pool: '30 holders' },
      quickest: { playerId: 13, name: 'Cy Quick', percentile: 97, pool: '50 strikers' },
      goal: {
        scorer: 'Cy Quick',
        opponent: 'City',
        xg: 0.021,
        date: '6 February 2016',
        href: '/matches/500/replay?moment=77',
      },
    });
    // His own outfield players only: not the other club's, not the goalkeeper.
    expect(api.fetchPlayerDashboard.mock.calls.map(([id]) => id)).toEqual([10, 13]);
  });

  it('is null for a team outside the league, and reads nothing else', async () => {
    api.fetchHardestGoal.mockClear();
    expect(await clubCard(99)).toBeNull();
    expect(api.fetchPlayerDashboard).not.toHaveBeenCalled();
    expect(api.fetchHardestGoal).not.toHaveBeenCalled();
  });

  it('leaves off the players when one cannot be read, and a goal that is not there', async () => {
    api.fetchPlayerDashboard.mockRejectedValue(new Error('down'));
    api.fetchHardestGoal.mockResolvedValue(null);
    const card = await clubCard(3);
    expect(card).toMatchObject({ name: 'Rovers', over: -10, overRank: 3 });
    const none = await clubCard(2);
    for (const key of ['best', 'quickest', 'goal']) expect(none).not.toHaveProperty(key);
    api.fetchTeamHeader.mockRejectedValue(new Error('down'));
    expect(await clubCard(2)).not.toHaveProperty('scorer');
  });

  it('has no link to the goal when replays are off', async () => {
    api.fetchHardestGoal.mockResolvedValue({ ...goal, replay_enabled: false });
    expect((await clubCard(2))!.goal).not.toHaveProperty('href');
  });
});
