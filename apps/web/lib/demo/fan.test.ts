import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoStrings as S } from '@/lib/strings-demo';
import { LEICESTER, MOMENTS, PLAYERS, STRIKERS } from './cast';
import { seasonRun } from './fan';
import { buildScript } from './script';

const api = vi.hoisted(() => ({
  fetchTeamHeader: vi.fn(),
  fetchTeamDashboard: vi.fn(),
  fetchMatches: vi.fn(),
  fetchPlayerHeader: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchPlayerSearch: vi.fn(),
  fetchMatch: vi.fn(),
  fetchMatchMoments: vi.fn(),
  fetchMatchStats: vi.fn(),
  fetchMeta: vi.fn(),
}));
vi.mock('@/lib/api', () => api);

// Made-up figures: the real ones are only ever read from the data.
const CITY = 2;

/** The team's cards, with what a test wants to change. */
const dashboard = (change: { xpts?: number; xgRank?: number } = {}) => ({
  charts: [
    {
      id: 'points_left',
      kpis: [{ pts: 70, xpts: change.xpts ?? 55.4, rank_xpts: 6, of: 20 }],
    },
    {
      id: 'hero_kpis',
      kpis: [
        { id: 'xg_for', rank: change.xgRank ?? 2 },
        { id: 'npxg_per_shot', rank: 3 },
      ],
    },
    {
      id: 'team_style',
      rows: [
        { metric_id: 'directness', rank: 1 },
        { metric_id: 'field_tilt', rank: 17 },
      ],
    },
    {
      id: 'gd_bridge',
      rows: [{ key: 'goalkeeping_and_opposition_finishing', value: 9.4 }],
    },
  ],
});

/** A season of one match a week against City; `results` is a W, D or L a match. */
function season(results: string) {
  return [...results].map((result, i) => ({
    match_id: i,
    match_date: new Date(Date.UTC(2015, 7, 1 + 7 * i)).toISOString().slice(0, 10),
    home: { team_id: LEICESTER },
    away: { team_id: CITY },
    home_score: result === 'W' ? 2 : result === 'D' ? 1 : 0,
    away_score: result === 'L' ? 2 : result === 'D' ? 1 : 0,
  }));
}
/** Matches 21 to 25 are the best five; 16 to 20 are flat. */
const RESULTS = 'WDLDL'.repeat(3) + 'DDDLL' + 'WWWWD' + 'WWDLL' + 'WWWWD' + 'DWD';

const moment = (id: number) => ({
  id,
  goal: true,
  team_id: LEICESTER,
  minute: 46,
  seconds: 10.4,
  metres_gained: 90.2,
  passes: 2,
  xg: 0.048,
  player: { id: 1, name: 'Sam Scorer' },
  steps: [
    { player: { id: 2, name: 'Fred First' } },
    { player: { id: 3, name: 'Pat Passer' } },
    { player: { id: 1, name: 'Sam Scorer' } },
  ],
});

const teamStats = (xg: number, possession: number) => ({
  possession_pct: possession,
  passes: 500,
  shots: 10,
  xg,
  big_chances: 2,
  corners: 4,
  pass_pct: 70.2,
  tackles_interceptions: 21,
  red_cards: 0,
});

const speed = (percentile: number) => ({
  charts: [
    {
      id: 'speed_on_ball',
      rows: [{ percentile, runs: 40, pool_size: 31, pool_label: '31 strikers' }],
    },
  ],
});
const speeds = new Map<number, number>();

beforeEach(() => {
  STRIKERS.forEach((s, i) =>
    speeds.set(s.playerId, s.playerId === PLAYERS.vardy ? 98.4 : 10 * (i + 1)),
  );
  api.fetchTeamHeader.mockResolvedValue({ name: 'Town' });
  api.fetchTeamDashboard.mockResolvedValue(dashboard());
  api.fetchMatches.mockResolvedValue(season(RESULTS));
  api.fetchPlayerHeader.mockResolvedValue({ name: 'Some One' });
  api.fetchPlayerDashboard.mockImplementation((id: number) =>
    Promise.resolve(speed(speeds.get(id)!)),
  );
  api.fetchPlayerSearch.mockResolvedValue({
    items: [
      {
        player_id: PLAYERS.mahrez,
        name: 'Ray Winger',
        sort_metric: { total: 12 },
        key_metrics: [{ metric_id: 'npxg', total: 6.04 }],
      },
    ],
  });
  api.fetchMatch.mockResolvedValue({
    replay_enabled: true,
    match_date: '2016-02-01',
    home: { team_id: CITY, name: 'City' },
    away: { team_id: LEICESTER, name: 'Town' },
    home_score: 1,
    away_score: 3,
  });
  api.fetchMatchMoments.mockImplementation((match: number) =>
    Promise.resolve({
      moments: Object.values(MOMENTS)
        .filter((m) => m.match === match)
        .map((m) => moment(m.moment)),
    }),
  );
  api.fetchMatchStats.mockResolvedValue({
    teams: { home: teamStats(1.1, 66.4), away: teamStats(2.9, 33.6) },
  });
  api.fetchMeta.mockResolvedValue(null);
});

const build = () => buildScript('fan');
const stop = async (id: string) => (await build())!.stops.find((s) => s.id === id);

describe('the fan’s route', () => {
  it('runs ten stops in under its five and three quarter minutes', async () => {
    const script = await build();
    expect(script!.stops.map((s) => s.id)).toEqual([
      'vote',
      'record',
      'fastest',
      'volley',
      'mahrez',
      'night',
      'city',
      'run',
      'season-ask',
      'champions',
    ]);
    const seconds = script!.stops.reduce((sum, s) => sum + s.seconds, 0);
    expect(seconds).toBeGreaterThanOrEqual(300);
    expect(seconds).toBeLessThanOrEqual(345);
  });

  it('reads the volley, the scorer and the night from the data', async () => {
    expect((await stop('volley'))!.facts).toMatchObject({
      xg: 5,
      odds: 21,
      first: 'First',
      passer: 'Passer',
    });
    expect((await stop('mahrez'))!.facts).toEqual({ name: 'Winger', goals: 12, npxg: '6.0' });
    // Before 1 February the side that had won more stood first.
    expect((await stop('night'))!.facts).toMatchObject({ place: 1, theirs: 2 });
    expect((await stop('city'))!.facts).toMatchObject({ loser: 'City', share: 66 });
    expect((await stop('champions'))!.facts).toMatchObject({ over: 15, saved: 9, xg: 5 });
  });

  it('has words for every stop and both sides, with no figure missing', async () => {
    const script = await build();
    const last = script!.stops.at(-1)!;
    const said = [
      ...script!.stops.map((s) => S.stop({ id: s.id, facts: { ...s.facts, side: 'skill' } })),
      S.spell.verdict(true, script!.stops.find((s) => s.id === 'run')!.facts),
      ...Object.values(S.sides).map((w) => [
        w.numbers(last.facts),
        w.text(last.facts),
        w.open(last.facts),
      ]),
    ];
    expect(JSON.stringify(said)).not.toMatch(/undefined|NaN/);
  });

  it('drops the race once Vardy is not the quickest of the four', async () => {
    speeds.set(PLAYERS.vardy, 5);
    const script = await build();
    expect(script!.strikers).toBeUndefined();
    expect(script!.stops.map((s) => s.id)).not.toContain('fastest');
  });

  it.each([
    ['the points match the chances', { xpts: 68 }],
    ['they did not make the chances', { xgRank: 9 }],
  ])('is not offered once %s', async (_, change) => {
    api.fetchTeamDashboard.mockResolvedValue(dashboard(change));
    expect(await build()).toBeNull();
  });

  it('drops the goals and the night when their replays are not there', async () => {
    api.fetchMatch.mockResolvedValue({ replay_enabled: false });
    const script = await build();
    expect(script!.stops.map((s) => s.id)).toEqual([
      'vote',
      'fastest',
      'mahrez',
      'run',
      'season-ask',
      'champions',
    ]);
  });
});

describe('the season five matches at a time', () => {
  it('names the spell that beat the others on offer, and what came before it', () => {
    const run = seasonRun(season(RESULTS) as never)!;
    expect(run.best).toBe(21);
    expect(run.spells).toHaveLength(8);
    expect(run.spells[7]).toMatchObject({ from: 36, to: 38 });
    expect(run.choices.map((c) => c.from)).toEqual([16, 21, 26]);
    expect(run.choices[0]!.months).toBe('November to December');
  });

  it('is not asked when two on offer were level', () => {
    const level = 'W'.repeat(25) + 'W'.repeat(5);
    expect(seasonRun(season(level) as never)).toBeNull();
  });
});
