import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createRatingsDb } from './seed-ratings';
import { createTestApp } from './test-app';

type Rec = Record<string, unknown>;
interface Card {
  id: string;
  type: string;
  has_data: boolean;
  empty_reason: string | null;
  caveats: string[];
  labels: string[];
  series: Rec[];
  rows: Rec[];
  meta: Rec;
  period_scope: string;
}
interface Dashboard {
  view: string;
  charts: Card[];
  failed_charts: string[];
  period: unknown;
  period_applied_to: number;
}

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createSeededDb(2) });
});
afterAll(async () => {
  await app.close();
});
const get = (url: string) => request(app.getHttpServer()).get(url);
const card = (d: Dashboard, id: string) => d.charts.find((c) => c.id === id) as Card;

describe('GET /compare', () => {
  it('builds the radar, table, shot maps, verdict and context with nothing failed and every card a snapshot', async () => {
    const { body } = (await get('/compare?ids=1,2&comp=9001_1').expect(200)) as { body: Dashboard };
    expect(body.view).toBe('compare');
    expect(body.charts.map((c) => c.id)).toEqual([
      'radar_overlay',
      'metric_table',
      'shot_maps',
      'compare_verdict',
      'compare_context',
    ]);
    expect(body.failed_charts).toEqual([]);
    expect(body.period).toBeNull();
    expect(body.period_applied_to).toBe(0);
    expect(body.charts.every((c) => c.period_scope === 'snapshot')).toBe(true);
  });

  it('names players by their known name and carries a short name, never the legal name', async () => {
    const { body } = (await get('/compare?ids=1,2&comp=9001_1').expect(200)) as { body: Dashboard };
    const players = card(body, 'metric_table').meta['players'] as {
      name: string;
      short_name: string;
    }[];
    expect(players.map((p) => [p.name, p.short_name])).toEqual([
      ['Target', 'Target'],
      ['Twin Twain', 'Twain'],
    ]);
    expect(JSON.stringify(card(body, 'radar_overlay').series)).not.toContain('"Twin"');
  });

  it('gives each radar row the per-90 figure and the season total next to the percentile', async () => {
    const { body } = (await get('/compare?ids=1,2&comp=9001_1').expect(200)) as { body: Dashboard };
    const rows = card(body, 'radar_overlay').rows as unknown as {
      values: Record<string, unknown>[];
    }[];
    for (const row of rows)
      for (const v of row.values)
        expect(Object.keys(v)).toEqual(expect.arrayContaining(['percentile', 'per90', 'total']));
  });

  it('returns a verdict with one entry per player and lines in words', async () => {
    const { body } = (await get('/compare?ids=1,2&comp=9001_1').expect(200)) as { body: Dashboard };
    const verdict = card(body, 'compare_verdict').meta['verdict'] as {
      lines: string[];
      per_player: { player_id: number; best: string[]; weakest: string[] }[];
    };
    expect(verdict.per_player.map((v) => v.player_id)).toEqual([1, 2]);
    expect(verdict.lines.length).toBeGreaterThan(0);
    expect(verdict.per_player[0]?.best.length).toBeGreaterThan(0);
  });

  it('returns availability, shares and reliability context per player', async () => {
    const { body } = (await get('/compare?ids=1,2&comp=9001_1').expect(200)) as { body: Dashboard };
    const players = card(body, 'compare_context').meta['players'] as {
      player_id: number;
      context: Record<string, unknown> | null;
    }[];
    expect(players).toHaveLength(2);
    const target = players[0]!.context!;
    expect(target).toMatchObject({ team_matches: 1, apps: 0, missed: 1, penalties: 0 });
    expect(Object.keys(target)).toEqual(
      expect.arrayContaining([
        'apps',
        'starts',
        'team_matches',
        'missed',
        'injury_subs',
        'minutes_share',
        'age_at_start',
        'penalties',
        'npxg_share',
        'state',
        'small_sample',
      ]),
    );
    expect(target['npxg_share']).toBe(1);
    expect(target['age_at_start']).toBe(24);
    expect(card(body, 'compare_context').meta['luck_heavy']).toEqual(expect.any(Array));
  });

  it("echoes each player's role label in meta.players", async () => {
    const table = card((await get('/compare?ids=1,2&comp=9001_1')).body, 'metric_table');
    expect(
      (table as unknown as { meta: { players: Rec[] } }).meta.players.map((p) => p['role_label']),
    ).toEqual(['Poacher', 'Poacher']);
  });

  it('overlays one polygon per player on the axes every player has a percentile for', async () => {
    const radar = card((await get('/compare?ids=1,2&comp=9001_1')).body, 'radar_overlay');
    expect(radar.type).toBe('radar');
    expect(radar.labels).toEqual([
      'Non-penalty goals',
      'Non-penalty shots',
      'Non-penalty xG',
      'Expected assists (xA)',
      'Key passes',
    ]);
    expect(radar.series.map((s) => [s['name'], s['values']])).toEqual([
      ['Target', [90, 90, 90, 90, 90]],
      ['Twin Twain', [70, 70, 70, 70, 70]],
    ]);
    expect(radar.caveats).toEqual([]);
  });

  it('names the leader of each metric from the raw figure and leaves ties without one', async () => {
    const table = card((await get('/compare?ids=1,2&comp=9001_1')).body, 'metric_table');
    const row = (id: string) => table.rows.find((r) => r['metric_id'] === id) as Rec;
    expect(row('np_goals')['leader_player_id']).toBe(2); // 0.6 vs 0.4
    expect(row('np_shots')['leader_player_id']).toBeNull(); // 3 vs 3
    expect(row('np_goals')['key']).toBe(true);
    expect(row('np_goals')['values']).toEqual([
      { player_id: 1, value: 0.4, total: 8, percentile: 90, pool_size: 40 },
      { player_id: 2, value: 0.6, total: 12, percentile: 70, pool_size: 40 },
    ]);
  });

  it("puts every player's shots on one card, highest xG first, with per-player totals", async () => {
    const maps = card((await get('/compare?ids=1,2&comp=9001_1')).body, 'shot_maps');
    expect(maps.type).toBe('shot_map');
    expect(maps.rows.map((r) => [r['player_id'], r['xg']])).toEqual([
      [1, 0.5],
      [1, 0.3],
      [1, 0.1],
      [2, 0.2],
    ]);
    expect(maps.series[0]).toMatchObject({
      name: 'Target',
      player_id: 1,
      shots: 3,
      shown: 3,
      goals: 1,
    });
    expect(maps.series[0]?.['xg'] as number).toBeCloseTo(0.9, 9);
    expect(maps.series[1]).toMatchObject({ name: 'Twin Twain', shots: 1, goals: 0 });
  });

  it('states when players come from different competition-seasons', async () => {
    const { body } = (await get('/compare?ids=1,3').expect(200)) as { body: Dashboard };
    expect(card(body, 'radar_overlay').caveats.join(' ')).toMatch(/different competition-seasons/);
    expect(card(body, 'metric_table').caveats.join(' ')).toMatch(/different competition-seasons/);
  });

  it('keeps the dashboard when players share no ranked metrics: empty cards carry a reason', async () => {
    const { body } = (await get('/compare?ids=1,6&comp=9001_1').expect(200)) as { body: Dashboard };
    expect(body.failed_charts).toEqual([]);
    const radar = card(body, 'radar_overlay');
    expect(radar.has_data).toBe(false);
    expect(radar.empty_reason).toMatch(/radar needs 3/);
    expect(card(body, 'metric_table').empty_reason).toMatch(/share no ranked metrics/);
  });

  it('answers 400 for a bad id list or duplicates, 404 for an unknown player or season', async () => {
    await get('/compare?ids=1').expect(400);
    await get('/compare?ids=1,2,3,4').expect(400);
    await get('/compare?ids=a,b').expect(400);
    await get('/compare').expect(400);
    await get('/compare?ids=1,1').expect(400);
    await get('/compare?ids=1,999').expect(404);
    await get('/compare?ids=1,2&comp=nope').expect(404);
  });
});

describe('GET /compare with position ratings', () => {
  let rated: INestApplication;
  beforeAll(async () => {
    rated = await createTestApp({ DUCKDB_PATH: await createRatingsDb() });
  });
  afterAll(async () => {
    await rated.close();
  });
  const notices = async (ids: string) => {
    const res = await request(rated.getHttpServer()).get(`/compare?ids=${ids}`).expect(200);
    const dash = res.body as Dashboard;
    expect(dash.failed_charts).toEqual([]);
    return ['radar_overlay', 'metric_table'].map((id) => card(dash, id).meta['role_notice']);
  };

  it('gives a notice for a 6 beside an 8, on the radar and the table', async () => {
    const [radar, table] = await notices('301,302');
    expect(radar).toContain('They do different jobs');
    expect(table).toBe(radar);
  });

  it('gives none for two 6s, two 8s or a player between roles', async () => {
    for (const ids of ['301,303', '302,307', '302,304'])
      expect(await notices(ids), ids).toEqual([null, null]);
  });
});
