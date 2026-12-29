import { metricById } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import {
  buildMetricTable,
  buildRadarOverlay,
  commonMetrics,
  leaderOf,
  roleNotice,
  type ComparedPlayer,
} from './compare.cards';

const player = (group: ComparedPlayer['positionGroup']): ComparedPlayer => ({
  playerId: 1,
  name: 'P',
  shortName: 'P',
  ageAtStart: null,
  teamName: null,
  compSeason: 'c',
  positionGroup: group,
  roleLabel: null,
  minutes: 1000,
  metrics: new Map(),
});

describe('leaderOf', () => {
  const v = (a: number | null, b: number | null) => [
    { player_id: 1, value: a },
    { player_id: 2, value: b },
  ];
  it('picks the higher figure for higher_better and the lower for lower_better', () => {
    expect(leaderOf(metricById('np_goals')!, v(0.4, 0.6))).toBe(2);
    expect(leaderOf(metricById('fouls_committed')!, v(1.2, 0.8))).toBe(2);
  });
  it('names no leader for a neutral metric, a tie, or a missing value', () => {
    expect(leaderOf(metricById('clearances')!, v(3, 1))).toBeNull();
    expect(leaderOf(metricById('np_goals')!, v(0.4, 0.4))).toBeNull();
    expect(leaderOf(metricById('np_goals')!, v(0.4, null))).toBeNull();
  });
});

describe('commonMetrics', () => {
  it('is the metrics every group is ranked on, key metrics of the first player first', () => {
    const st = commonMetrics([player('ST'), player('ST')]).map((m) => m.id);
    expect(st.slice(0, 4)).toEqual(['np_goals', 'np_shots', 'npxg', 'xa']);
    const mixed = commonMetrics([player('ST'), player('CB')]).map((m) => m.id);
    expect(mixed).toContain('progressive_carries');
    expect(mixed).not.toContain('np_goals');
  });
  it('leaves panel metrics out, so the comparison and its verdict stay on the core set', () => {
    const cb = commonMetrics([player('CB'), player('CB')]).map((m) => m.id);
    expect(cb).not.toContain('aerials_won');
    expect(cb).not.toContain('aerial_win_pct');
  });
  it('is empty when a player has no position group', () => {
    expect(commonMetrics([player('ST'), player(null)])).toEqual([]);
  });
});

const metric = (per90: number, percentile: number) => ({
  metric_id: 'np_goals',
  total: per90 * 20,
  per90,
  percentile,
  pool_size: 40,
});
const withMetrics = (
  id: number,
  name: string,
  role: string | null,
  per90: number,
  percentile: number,
): ComparedPlayer => ({
  ...player('ST'),
  playerId: id,
  name,
  roleLabel: role,
  metrics: new Map(
    ['np_goals', 'np_shots', 'npxg', 'xa', 'key_passes'].map((m) => [
      m,
      { ...metric(per90, percentile), metric_id: m },
    ]),
  ),
});

describe('compare cards for narration', () => {
  const ctx = {
    db: {} as Db,
    players: [
      withMetrics(1, 'Ana Silva', 'Poacher', 0.6, 90),
      withMetrics(2, 'Bo Lee', null, 0.4, 60),
    ],
  };

  it("carries each player's role label in meta.players", async () => {
    const card = (await buildMetricTable(ctx)).toCard();
    expect(
      (card.meta['players'] as { role_label: string | null }[]).map((p) => p.role_label),
    ).toEqual(['Poacher', null]);
  });

  it('writes each figure on a field named after the player and a leaders sentence', async () => {
    const card = (await buildMetricTable(ctx)).toCard();
    const row = card.rows.find((r) => r['metric_id'] === 'np_goals')!;
    expect(row['Ana Silva']).toBe(0.6);
    expect(row['Bo Lee']).toBe(0.4);
    expect(card.insight).toBe(
      'Ana Silva leads 5; Bo Lee leads 0 of 5 metrics with a clear leader.',
    );
  });

  it('keeps two players with the same name apart by id', async () => {
    const twins = {
      db: {} as Db,
      players: [withMetrics(1, 'Sam', null, 0.6, 90), withMetrics(2, 'Sam', null, 0.4, 60)],
    };
    const row = (await buildMetricTable(twins)).toCard().rows[0]!;
    expect(row['Sam #1']).toBe(0.6);
    expect(row['Sam #2']).toBe(0.4);
  });

  it('describes the widest radar gap', async () => {
    expect((await buildRadarOverlay(ctx)).toCard().insight).toContain(
      'Ana Silva at the 90th percentile against Bo Lee at the 60th',
    );
  });
});

describe('speed on the ball', () => {
  const figure = (percentile: number) => ({ percentile, runs: 40, pool_size: 64 });
  const pair = (
    a: number,
    b: number,
    second: ComparedPlayer['positionGroup'] = 'ST',
  ): { db: Db; players: ComparedPlayer[] } => ({
    db: { all: async () => [] } as unknown as Db,
    players: [
      { ...withMetrics(1, 'Ana Silva', null, 0.6, 90), speed: figure(a) },
      { ...withMetrics(2, 'Bo Lee', null, 0.4, 60), positionGroup: second, speed: figure(b) },
    ],
  });
  const speedRow = async (ctx: ReturnType<typeof pair>) =>
    (await buildMetricTable(ctx)).toCard().rows.find((r) => r['metric_id'] === 'speed_on_ball');

  it('adds one row and one spoke, percentiles only, with what they are read against', async () => {
    const row = await speedRow(pair(97, 40));
    expect(row).toMatchObject({
      unit: 'percentile',
      kind: 'percentile',
      leader_player_id: 1,
      'Ana Silva': 97,
    });
    expect((row!['values'] as unknown[])[0]).toEqual({
      player_id: 1,
      value: 97,
      total: null,
      runs: 40,
      percentile: 97,
      pool_size: 64,
      pool_label: '64 strikers',
    });
    const radar = (await buildRadarOverlay(pair(97, 40))).toCard();
    expect(radar.labels.at(-1)).toBe('Speed on the ball');
    expect(radar.series.map((s) => (s['values'] as number[]).at(-1))).toEqual([97, 40]);
  });

  it('names no leader across position groups or on a tie', async () => {
    expect((await speedRow(pair(97, 40, 'CB')))!['leader_player_id']).toBeNull();
    expect((await speedRow(pair(50, 50)))!['leader_player_id']).toBeNull();
  });

  it('is left out when any player has no figure', async () => {
    const ctx = pair(97, 40);
    const without = { db: ctx.db, players: [ctx.players[0]!, { ...player('ST'), speed: null }] };
    expect(await speedRow(without)).toBeUndefined();
    expect((await buildRadarOverlay(without)).toCard().labels).not.toContain('Speed on the ball');
  });
});

describe('roleNotice', () => {
  /** Invented ratings: the group and the between-roles mark of each player id. */
  const rated: Record<number, [string, boolean]> = {
    1: ['MID6', false],
    2: ['MID8', false],
    3: ['MID6', false],
    4: ['MID8', true],
    5: ['MID8', false],
  };
  const notice = (...ids: number[]) =>
    roleNotice({
      db: {
        all: async (_sql: string, params: unknown[]) => {
          const row = rated[params[1] as number];
          return row ? [{ rating_group: row[0], between_roles: row[1] }] : [];
        },
      } as unknown as Db,
      players: ids.map((id) => ({ ...player('DM_CM'), playerId: id, name: `P${id}` })),
    });

  it('tells a 6 and an 8 apart', async () => {
    expect(await notice(1, 2)).toBe(
      'P1 plays as a holding midfielder (6); P2 plays as a box-to-box player or playmaker (8). They do different jobs, so read the figures with that in mind.',
    );
    expect(await notice(2, 1, 3)).toContain('P1 and P3 play as holding midfielders (6)');
  });

  it('says nothing for two of a kind, a player between roles or an unrated one', async () => {
    expect(await notice(1, 3)).toBeNull();
    expect(await notice(2, 5)).toBeNull();
    expect(await notice(1, 4)).toBeNull();
    expect(await notice(1, 9)).toBeNull();
  });
});
