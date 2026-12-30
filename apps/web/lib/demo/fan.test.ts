import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoStrings as S } from '@/lib/strings-demo';
import { LEICESTER, MOMENTS, PLAYERS, STRIKERS } from './cast';
import { buildScript } from './script';
import { FIRST_SEED, playSeasons } from './seasons';

const api = vi.hoisted(() => ({
  fetchTeamHeader: vi.fn(),
  fetchTeamDashboard: vi.fn(),
  fetchMatches: vi.fn(),
  fetchPlayerHeader: vi.fn(),
  fetchPlayerDashboard: vi.fn(),
  fetchPlayerSearch: vi.fn(),
  fetchMatch: vi.fn(),
  fetchMatchMoments: vi.fn(),
  fetchMatchOutcomes: vi.fn(),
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
    match_id: i + 1,
    match_date: new Date(Date.UTC(2015, 7, 1 + 7 * i)).toISOString().slice(0, 10),
    home: { team_id: LEICESTER, name: 'Town' },
    away: { team_id: CITY, name: 'City' },
    home_score: result === 'W' ? 2 : result === 'D' ? 1 : 0,
    away_score: result === 'L' ? 2 : result === 'D' ? 1 : 0,
  }));
}
/** City lead at halfway; Leicester draw level after match 24 and stay top. */
const RESULTS = 'L'.repeat(12) + 'W'.repeat(26);

/** Every match's chances, the same for each: the home side the likelier. */
const outcomes = (matches: ReturnType<typeof season>) =>
  matches.map((m) => ({
    match_id: m.match_id,
    home_team_id: m.home.team_id,
    away_team_id: m.away.team_id,
    p_home: 0.5,
    p_draw: 0.3,
    p_away: 0.2,
  }));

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
  api.fetchMatchOutcomes.mockResolvedValue(outcomes(season(RESULTS)));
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
  api.fetchMeta.mockResolvedValue(null);
});

const build = () => buildScript('fan');
const stop = async (id: string) => (await build())!.stops.find((s) => s.id === id);

const IDS = [
  'vote',
  'record',
  'fastest',
  'volley',
  'mahrez',
  'race',
  'season-ask',
  'seasons',
  'club',
  'champions',
];

describe('the fan’s route', () => {
  it('runs ten stops in under its five and three quarter minutes', async () => {
    const script = await build();
    expect(script!.stops.map((s) => s.id)).toEqual(IDS);
    const seconds = script!.stops.reduce((sum, s) => sum + s.seconds, 0);
    expect(seconds).toBeGreaterThanOrEqual(330);
    expect(seconds).toBeLessThanOrEqual(345);
  });

  it('reads the volley, the scorer and the race from the data', async () => {
    expect((await stop('volley'))!.facts).toMatchObject({
      xg: 5,
      odds: 21,
      first: 'First',
      passer: 'Passer',
    });
    expect((await stop('mahrez'))!.facts).toEqual({ name: 'Winger', goals: 12, npxg: '6.0' });
    const script = await build();
    expect(script!.race!.topForGood).toBe(24);
    expect(script!.race!.clubs.map((c) => c.name)).toEqual(['Town', 'City']);
  });

  it('plays the season again from the first seed, and keeps what full time needs', async () => {
    const script = await build();
    const ours = playSeasons(script!.seasons!, FIRST_SEED).clubs.find(
      (c) => c.teamId === LEICESTER,
    );
    expect((await stop('champions'))!.facts).toMatchObject({
      over: 15,
      saved: 9,
      xg: 5,
      topForGood: 24,
      titles: ours!.titles,
    });
  });

  it('has words for every stop and both sides, with no figure missing', async () => {
    const script = await build();
    const last = script!.stops.at(-1)!;
    const said = [
      ...script!.stops.map((s) => S.stop({ id: s.id, facts: { ...s.facts, side: 'skill' } })),
      ...Object.values(S.sides).map((w) => [
        w.numbers(last.facts),
        w.text(last.facts),
        w.open(last.facts),
      ]),
    ];
    expect(JSON.stringify(said)).not.toMatch(/undefined|NaN/);
  });

  it('opens every stop in twenty words or fewer', async () => {
    const script = await build();
    for (const s of script!.stops) {
      const { body } = S.stop({ id: s.id, facts: { ...s.facts, side: 'skill' } });
      expect(body.split(/\s+/).length, `${s.id}: ${body}`).toBeLessThanOrEqual(20);
    }
  });

  it('drops the race of strikers once Vardy is not the quickest of the four', async () => {
    speeds.set(PLAYERS.vardy, 5);
    const script = await build();
    expect(script!.strikers).toBeUndefined();
    expect(script!.stops.map((s) => s.id)).not.toContain('fastest');
  });

  it('drops the title race when there was none to tell', async () => {
    api.fetchMatches.mockResolvedValue(season('W'.repeat(38)));
    const script = await build();
    expect(script!.race).toBeUndefined();
    expect(script!.stops.map((s) => s.id)).not.toContain('race');
  });

  it('drops the thousand seasons and the clubs when a match has no chances', async () => {
    api.fetchMatchOutcomes.mockRejectedValue(new Error('down'));
    const script = await build();
    expect(script!.seasons).toBeUndefined();
    expect(script!.stops.map((s) => s.id)).toEqual(
      IDS.filter((id) => id !== 'seasons' && id !== 'club'),
    );
  });

  it.each([
    ['the points match the chances', { xpts: 68 }],
    ['they did not make the chances', { xgRank: 9 }],
  ])('is not offered once %s', async (_, change) => {
    api.fetchTeamDashboard.mockResolvedValue(dashboard(change));
    expect(await build()).toBeNull();
  });

  it('drops the goals when their replays are not there', async () => {
    api.fetchMatch.mockResolvedValue({ replay_enabled: false });
    const script = await build();
    expect(script!.stops.map((s) => s.id)).toEqual(
      IDS.filter((id) => id !== 'record' && id !== 'volley'),
    );
  });
});
