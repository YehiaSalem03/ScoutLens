import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

interface Card {
  id: string;
  type: string;
  has_data: boolean;
  empty_reason: string | null;
  caveats: string[];
  rows: Record<string, unknown>[];
  kpis: Record<string, unknown>[];
  meta: Record<string, unknown>;
  period_scope: string;
  insight: string;
}
interface Dashboard {
  view: string;
  charts: Card[];
  failed_charts: string[];
  period_applied_to: number;
}

/** Synthetic fixture A (comp-season 9001_1): two teams, two matches; Alpha won both. */
const ALPHA = 901;
const BETA = 902;

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());

describe('GET /teams', () => {
  it('returns the league table ordered by points, with xPts, points left and style ranks', async () => {
    const res = await http().get('/teams').expect(200);
    expect(res.body).toMatchObject({ comp_season: '9001_1', teams: 2 });
    expect(
      res.body.rows.map((r: { name: string; rank: number; pts: number }) => [
        r.rank,
        r.name,
        r.pts,
      ]),
    ).toEqual([
      [1, 'Synthetic FC Alpha', 6],
      [2, 'Synthetic FC Beta', 0],
    ]);
    const alpha = res.body.rows[0];
    expect(alpha.gd).toBe(3);
    expect(alpha.points_left).toBeCloseTo(alpha.xpts - 6, 9);
    expect(alpha.style_ranks).toMatchObject({ xpts: 1, field_tilt: 1 });
    expect(res.headers['etag']).toBeDefined();
  });

  it('adds high turnovers per match to each league row without changing the rest', async () => {
    const res = await http().get('/teams').expect(200);
    const alpha = res.body.rows[0];
    // Alpha won the ball high 13 times in 2 matches.
    expect(alpha.high_turnovers_per_match).toBe(6.5);
    expect(alpha).toMatchObject({ matches: 2, pts: 6, gd: 3 });
    expect(Object.keys(alpha)).toEqual([
      'rank',
      'team_id',
      'name',
      'matches',
      'pts',
      'xpts',
      'points_left',
      'gf',
      'ga',
      'gd',
      'xg_for',
      'xg_against',
      'xgd',
      'high_turnovers_per_match',
      'style_ranks',
    ]);
  });

  it('answers 404 for an unknown competition-season', async () => {
    await http().get('/teams?comp=nope').expect(404);
  });
});

describe('GET /teams/:id', () => {
  it('returns the season at a glance with the record and goal totals', async () => {
    const res = await http().get(`/teams/${ALPHA}`).expect(200);
    expect(res.body.glance).toMatchObject({ wins: 2, draws: 0, losses: 0 });
    expect(res.body.glance.gf).toBeGreaterThan(res.body.glance.ga);
  });

  it('returns the header with the table position', async () => {
    const res = await http().get(`/teams/${BETA}`).expect(200);
    expect(res.body).toMatchObject({
      team_id: BETA,
      name: 'Synthetic FC Beta',
      comp_season: '9001_1',
      rank: 2,
      teams: 2,
      matches: 2,
    });
    await http().get('/teams/999999').expect(404);
    await http().get(`/teams/${BETA}?comp=nope`).expect(404);
    await http().get('/teams/abc').expect(400);
  });
});

describe('GET /teams/:id/set-pieces', () => {
  it('returns the takers, and no shots when none followed a set piece', async () => {
    const res = await http().get(`/teams/${ALPHA}/set-pieces`).expect(200);
    expect(res.body).toMatchObject({
      team_id: ALPHA,
      comp_season: '9001_1',
      shots: { for: [], against: [] },
      targets: [],
    });
    // Player 90104 took all 4 of Alpha's corners.
    expect(res.body.takers).toHaveLength(1);
    expect(res.body.takers[0]).toMatchObject({ player_id: 90104, corners: 4, shots: 0, goals: 0 });
    expect(res.body.takers[0].name).toBeTruthy();
    expect(res.headers['etag']).toBeDefined();
  });

  it('404s for an unknown team or season and 400s for a bad id', async () => {
    await http().get('/teams/999999/set-pieces').expect(404);
    await http().get(`/teams/${ALPHA}/set-pieces?comp=nope`).expect(404);
    await http().get('/teams/abc/set-pieces').expect(400);
  });
});

describe('GET /teams/:id/dashboard', () => {
  it('builds every card with none failed, scope declared, and a reason on every empty card', async () => {
    const res = await http().get(`/teams/${ALPHA}/dashboard`).expect(200);
    const dash = res.body as Dashboard;
    expect(dash.view).toBe('team');
    expect(dash.failed_charts).toEqual([]);
    expect(dash.charts.map((c) => c.id)).toEqual([
      'points_left',
      'hero_kpis',
      'gd_bridge',
      'weak_positions',
      'team_style',
      'team_pressing',
      'set_pieces',
      'xpts_by_match',
      'actions',
    ]);
    for (const card of dash.charts) {
      expect(['snapshot', 'filtered', 'unfiltered']).toContain(card.period_scope);
      if (!card.has_data) expect(card.empty_reason, card.id).toBeTruthy();
    }
    expect(dash.period_applied_to).toBe(1);
    expect(dash.charts.find((c) => c.id === 'xpts_by_match')!.period_scope).toBe('filtered');
  });

  it('ranks high turnovers per match beside PPDA on the pressing card', async () => {
    const dash = (await http().get(`/teams/${ALPHA}/dashboard?window=season`).expect(200))
      .body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'team_pressing')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => r['metric_id'])).toEqual([
      'ppda',
      'high_turnovers',
      'high_turnover_shots',
    ]);
    // Alpha won the ball high 13 times in its 2 matches, once going on to shoot.
    expect(card.rows.find((r) => r['metric_id'] === 'high_turnovers')).toMatchObject({
      value: 6.5,
      rank: 1,
    });
    expect(card.kpis[0]).toMatchObject({ high_turnovers: 13, high_turnover_shots: 1 });
    expect(card.insight).toMatch(/6\.5 times a match \(1st of 2\), and 8% of those possessions/);
  });

  it('totals set pieces so that every type and the own goals add up to the season', async () => {
    const dash = (await http().get(`/teams/${ALPHA}/dashboard?window=season`).expect(200))
      .body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'set_pieces')!;
    const row = (side: string, origin: string) =>
      card.rows.find((r) => r['side'] === side && r['origin'] === origin)!;
    // Alpha took 4 corners in its 2 matches and no shot followed any of them.
    expect(row('for', 'corner')).toMatchObject({ restarts: 4, shots: 0, goals: 0, rank_shots: 1 });
    expect(row('for', 'penalty')).toMatchObject({ shots: 1, goals: 1, restarts: null });
    expect(row('for', 'open_play')).toMatchObject({ shots: 5, goals: 2, rank_shots: null });
    expect(card.insight).toBe('Synthetic FC Alpha had no set-piece shots.');
    // Alpha's 4 goals are 2 from open play, 1 penalty and 1 own goal; it conceded 1, from open play.
    expect(card.meta['own_goals']).toEqual({ for: 1, against: 0 });
    const sum = (side: string, key: string) =>
      card.rows.filter((r) => r['side'] === side).reduce((a, r) => a + (r[key] as number), 0);
    expect(sum('for', 'goals') + 1).toBe(4);
    expect(sum('against', 'goals')).toBe(1);

    const league = (await http().get('/teams').expect(200)).body as {
      rows: { team_id: number; xg_for: number; xg_against: number }[];
    };
    const alpha = league.rows.find((r) => r.team_id === ALPHA)!;
    expect(sum('for', 'xg')).toBeCloseTo(alpha.xg_for, 9);
    expect(sum('against', 'xg')).toBeCloseTo(alpha.xg_against, 9);

    // The older share still follows the whole possession: every fixture shot is from Regular Play.
    const share = dash.charts
      .find((c) => c.id === 'team_style')!
      .kpis.find((k) => k['id'] === 'set_piece_xg_share')!;
    expect(share['value']).toBe(0);
    expect(share['total_xg']).toBeCloseTo(row('for', 'open_play')['xg'] as number, 9);
  });

  it('closes the goal-difference bridge and reports points left', async () => {
    const dash = (await http().get(`/teams/${ALPHA}/dashboard?window=season`).expect(200))
      .body as Dashboard;
    const bridge = dash.charts.find((c) => c.id === 'gd_bridge')!;
    const bars = bridge.rows.filter((r) => r['kind'] === 'delta').map((r) => r['value'] as number);
    const total = bridge.rows.find((r) => r['kind'] === 'total')!['value'] as number;
    expect(total).toBe(3);
    expect(Math.abs(bars.reduce((s, v) => s + v, 0) - total)).toBeLessThan(1e-9);
    const pts = dash.charts.find((c) => c.id === 'points_left')!;
    expect(pts.kpis[0]).toMatchObject({ pts: 6, matches: 2 });
  });

  it('explains weak positions when no group has enough ranked minutes', async () => {
    const dash = (await http().get(`/teams/${ALPHA}/dashboard`).expect(200)).body as Dashboard;
    const weak = dash.charts.find((c) => c.id === 'weak_positions')!;
    expect(weak.has_data).toBe(false);
    expect(weak.empty_reason).toMatch(/minutes/);
    const actions = dash.charts.find((c) => c.id === 'actions')!;
    expect(actions.has_data || actions.empty_reason).toBeTruthy();
  });

  it('echoes the window and 404s for an unknown team', async () => {
    const dash = (await http().get(`/teams/${ALPHA}/dashboard?window=last_10`).expect(200))
      .body as { period: { preset: string } };
    expect(dash.period.preset).toBe('last_10');
    await http().get('/teams/999999/dashboard').expect(404);
  });
});
