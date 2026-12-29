import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRatingsDb, POOL, WIDE } from './seed-ratings';
import { createTestApp } from './test-app';

interface Card {
  id: string;
  type: string;
  has_data: boolean;
  empty_reason: string | null;
  caveats: string[];
  rows: Record<string, unknown>[];
  kpis: Record<string, unknown>[];
  series: Record<string, unknown>[];
  meta: Record<string, unknown>;
  insight: string;
  period_scope: string;
  period: { preset: string } | null;
}
interface Dashboard {
  charts: Card[];
  failed_charts: string[];
  period_applied_to: number;
  period: { preset: string; matches: number } | null;
}

/** Synthetic fixture players (fixture A, comp-season 9001_1): a GK, a CB and a ST with shots. */
const GK = 90101;
const CB = 90103;
const CB_LEFT = 90104;
const ST = 90110;
const FIXTURE_PLAYERS = Array.from({ length: 13 }, (_, i) => 90101 + i);

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());

describe('GET /players/:id', () => {
  it('returns the header for the default competition-season, cached per data version', async () => {
    const res = await http().get(`/players/${ST}`).expect(200);
    expect(res.body).toMatchObject({
      player_id: ST,
      comp_season: '9001_1',
      position_group: 'ST',
      matches: 2,
      age_at_start: null,
      age_source: null,
    });
    expect(res.body.seasons).toHaveLength(1);
    expect(res.headers['etag']).toBeDefined();
    const again = await http()
      .get(`/players/${ST}`)
      .set('If-None-Match', res.headers['etag']!)
      .expect(304);
    expect(again.status).toBe(304);
  });

  it('answers 404 for an unknown player or a competition-season the player is not in, 400 for a bad id', async () => {
    await http().get('/players/999999').expect(404);
    await http().get(`/players/${ST}?comp=nope`).expect(404);
    await http().get('/players/abc').expect(400);
  });

  it('does not capture /players/search as an id', async () => {
    const res = await http().get('/players/search?q=Noor').expect(200);
    expect(res.body.items[0].player_id).toBe(ST);
  });
});

describe('GET /players/:id/dashboard', () => {
  it('builds all fifteen cards, none failed, with the scope declared on each', async () => {
    const dash = (await http().get(`/players/${ST}/dashboard`).expect(200)).body as Dashboard;
    expect(dash.charts.map((c) => c.id)).toEqual([
      'highlights',
      'rating',
      'radar',
      'form_trend',
      'key_metrics_table',
      'speed_on_ball',
      'aerials',
      'possession_adjusted',
      'chance_creation',
      'crossing',
      'pressing',
      'game_state',
      'vaep',
      'top_actions',
      'similar_preview',
    ]);
    expect(dash.failed_charts).toEqual([]);
    expect(dash.period?.preset).toBe('last_5');
    expect(dash.period_applied_to).toBe(1);
    const scopes = Object.fromEntries(dash.charts.map((c) => [c.id, c.period_scope]));
    expect(scopes).toEqual({
      highlights: 'snapshot',
      rating: 'snapshot',
      radar: 'snapshot',
      form_trend: 'filtered',
      key_metrics_table: 'snapshot',
      speed_on_ball: 'snapshot',
      aerials: 'snapshot',
      possession_adjusted: 'snapshot',
      chance_creation: 'snapshot',
      crossing: 'snapshot',
      pressing: 'snapshot',
      game_state: 'snapshot',
      vaep: 'snapshot',
      top_actions: 'snapshot',
      similar_preview: 'snapshot',
    });
  });

  it('smoke-tests every builder over every fixture player: nothing fails, nothing is silently empty', async () => {
    for (const id of FIXTURE_PLAYERS) {
      const dash = (await http().get(`/players/${id}/dashboard`).expect(200)).body as Dashboard;
      expect(dash.failed_charts, `player ${id}`).toEqual([]);
      for (const card of dash.charts) {
        if (card.has_data) continue;
        expect(card.empty_reason?.trim(), `player ${id} card ${card.id}`).toBeTruthy();
      }
    }
  });

  it('explains why highlights and the radar are empty on a pool too small to rank', async () => {
    const dash = (await http().get(`/players/${ST}/dashboard`).expect(200)).body as Dashboard;
    const byId = Object.fromEntries(dash.charts.map((c) => [c.id, c]));
    expect(byId['highlights']?.has_data).toBe(false);
    expect(byId['highlights']?.empty_reason).toMatch(/percentile/i);
    expect(byId['radar']?.has_data).toBe(false);
    expect(byId['similar_preview']?.empty_reason).toBeTruthy();
    expect(byId['key_metrics_table']?.rows.length).toBeGreaterThan(0);
  });

  it('counts the aerial duels a centre-back won from the flagged headed clearances', async () => {
    // The left centre-back makes the headed clearance in each half; nobody on the other side lost
    // those exact duels in the fixture, so the rate is 4 of 4.
    const dash = (await http().get(`/players/${CB_LEFT}/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'aerials')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => r['metric_id'])).toEqual([
      'aerials_won',
      'aerials_lost',
      'aerial_win_pct',
    ]);
    const won = card.rows.find((r) => r['metric_id'] === 'aerials_won')!;
    // One headed clearance per half in each of the two fixture matches.
    expect(won['total']).toBe(4);
    expect(card.insight).toBe('Won 4 of 4 aerial duels (100.0%).');
  });

  it('says the goalkeeper has no aerial panel instead of drawing an empty one', async () => {
    const dash = (await http().get(`/players/${GK}/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'aerials')!;
    expect(card.has_data).toBe(false);
    expect(card.empty_reason).toMatch(/not ranked for goalkeepers/);
  });

  it('puts each raw defending count beside its possession-adjusted twin', async () => {
    const dash = (await http().get(`/players/${CB}/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'possession_adjusted')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => r['metric_id'])).toEqual([
      'tackles_won',
      'tackles_won_padj',
      'interceptions',
      'interceptions_padj',
      'possession_share',
    ]);
    const total = (id: string) => card.rows.find((r) => r['metric_id'] === id)!['total'] as number;
    const share = total('possession_share');
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(100);
    // The adjusted count is the raw one times the factor of the player's minutes-weighted share.
    const factor = 2 / (1 + Math.exp(-0.1 * (share - 50)));
    expect(total('tackles_won_padj')).toBeCloseTo(total('tackles_won') * factor, 9);
    expect(total('interceptions_padj')).toBeCloseTo(total('interceptions') * factor, 9);
    expect(card.insight).toMatch(
      /^The team had \d+\.\d% of the passes while the player was on the pitch/,
    );
  });

  it('puts key passes, assists and xA beside the shot-creating and xG chain figures', async () => {
    const dash = (await http().get(`/players/${ST}/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'chance_creation')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => r['metric_id'])).toEqual([
      'key_passes',
      'sca',
      'assists',
      'gca',
      'xa',
      'xg_chain',
      'xg_buildup',
    ]);
    const total = (id: string) => card.rows.find((r) => r['metric_id'] === id)!['total'] as number;
    // Each shot credits at most two actions, and a goal-creating action is a shot-creating one.
    expect(total('gca')).toBeLessThanOrEqual(total('sca'));
    expect(total('xg_buildup')).toBeLessThanOrEqual(total('xg_chain') + 1e-9);
    expect(card.insight).toMatch(/^\d+ shot-creating actions?, \d+ of them before a goal/);
  });

  it('puts counterpresses beside all pressures, with the share as context', async () => {
    // The fixture makes every fourth pressure a counterpress: this midfielder pressed 8 times, 4 of them straight after a loss.
    const dash = (await http().get(`/players/90106/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'pressing')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => [r['metric_id'], r['total']])).toEqual([
      ['pressures', 8],
      ['counterpressures', 4],
      ['counterpress_pct', 50],
    ]);
    expect(card.insight).toBe(
      '4 of 8 pressures (50.0%) came within 5 seconds of the team losing the ball.',
    );
  });

  it('counts a full-back open-play crosses and how many reached a teammate', async () => {
    const dash = (await http().get('/players/90105/dashboard').expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'crossing')!;
    expect(card.has_data).toBe(true);
    expect(card.rows.map((r) => r['metric_id'])).toEqual([
      'crosses',
      'cross_accuracy_pct',
      'cut_backs',
      'switches',
      'passes_into_box',
      'passes_into_final_third',
    ]);
    const total = (id: string) => card.rows.find((r) => r['metric_id'] === id)!['total'];
    expect(total('crosses')).toBe(4);
    expect(total('cross_accuracy_pct')).toBe(100);
    expect(card.insight).toMatch(
      /^Completed 4 of 4 open-play crosses \(100\.0%\)\. \d+ completed pass(es)? into the penalty area and \d+ into the final third\.$/,
    );
  });

  it('counts switches and entries into the box, and leaves the crossing sentence out without crosses', async () => {
    const dash = (await http().get('/players/90102/dashboard').expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'crossing')!;
    const total = (id: string) => card.rows.find((r) => r['metric_id'] === id)!['total'];
    expect(total('switches')).toBe(4);
    expect(total('passes_into_box')).toBe(4);
    expect(card.insight).toMatch(/^4 completed passes into the penalty area and \d+ into/);
  });

  it('says the goalkeeper has no crossing panel', async () => {
    const dash = (await http().get(`/players/${GK}/dashboard`).expect(200)).body as Dashboard;
    const card = dash.charts.find((c) => c.id === 'crossing')!;
    expect(card.has_data).toBe(false);
    expect(card.empty_reason).toMatch(/not ranked for goalkeepers/);
  });

  it('draws the form trend over the team matches and says why there is no comparison with 2 matches', async () => {
    const dash = (await http().get(`/players/${ST}/dashboard`).expect(200)).body as Dashboard;
    const form = dash.charts.find((c) => c.id === 'form_trend')!;
    expect(form.has_data).toBe(true);
    const points = (form.series[0] as { points: { match_number: number; played: boolean }[] })
      .points;
    expect(points.map((p) => p.match_number)).toEqual([1, 2]);
    expect(form.meta['comparison']).toMatchObject({ available: false });
    expect(form.caveats.join(' ')).toMatch(/needs at least/);
  });

  it('gives a goalkeeper a reasoned empty form trend, and falls back to the season for an unknown window', async () => {
    const dash = (await http().get(`/players/${GK}/dashboard?window=bogus`).expect(200))
      .body as Dashboard;
    expect(dash.period?.preset).toBe('season');
    const form = dash.charts.find((c) => c.id === 'form_trend')!;
    expect(form.has_data).toBe(false);
    expect(form.empty_reason).toMatch(/goalkeepers/);
  });
});

describe('GET /players/:id/pitch/:kind', () => {
  it('returns the shot map with one row per shot and the truncation stated as false', async () => {
    const card = (await http().get(`/players/${ST}/pitch/shots`).expect(200)).body as Card;
    expect(card).toMatchObject({
      id: 'shot_map',
      type: 'shot_map',
      has_data: true,
      period_scope: 'snapshot',
    });
    expect(card.rows).toHaveLength(3);
    expect(card.meta).toMatchObject({ total_rows: 3, shown_rows: 3, truncated: false });
    expect(card.meta['pitch']).toMatchObject({ length: 120, width: 80 });
  });

  it('returns the heatmap bins, the pass map and a defensive map with a reason when empty', async () => {
    const heat = (await http().get(`/players/${ST}/pitch/touches`).expect(200)).body as Card;
    expect(heat).toMatchObject({ type: 'heatmap', has_data: true });
    expect(heat.meta['grid']).toEqual({ cols: 24, rows: 16 });
    const passes = (await http().get(`/players/${ST}/pitch/passes`).expect(200)).body as Card;
    expect(passes).toMatchObject({ type: 'pass_map', has_data: true });
    const none = (await http().get(`/players/${GK}/pitch/shots`).expect(200)).body as Card;
    expect(none.has_data).toBe(false);
    expect(none.empty_reason).toMatch(/no shots/i);
    const def = (await http().get(`/players/${CB}/pitch/defensive`).expect(200)).body as Card;
    expect(def.type).toBe('defensive_map');
    expect(def.has_data || !!def.empty_reason).toBe(true);
  });

  it('rejects an unknown kind and a missing player', async () => {
    await http().get(`/players/${ST}/pitch/nope`).expect(400);
    await http().get('/players/999999/pitch/shots').expect(404);
  });
});

describe('GET /players/:id/report', () => {
  it('returns one payload with the header, summary, cards, data window and attribution', async () => {
    const res = await http().get(`/players/${ST}/report`).expect(200);
    expect(res.body.header).toMatchObject({ player_id: ST, comp_season: '9001_1' });
    expect(res.body.summary.source).toBe('deterministic');
    expect(res.body.summary.points).toHaveLength(4);
    expect(res.body.failed_cards).toEqual([]);
    expect(res.body.cards.map((c: { id: string }) => c.id).sort()).toEqual([
      'report_metrics',
      'shot_map',
    ]);
    // Fixture A has one competition and no similarity profiles: the reason is stated, not hidden.
    expect(res.body.similar).toMatchObject({ available: false, rows: [] });
    expect(res.body.similar.reason).toEqual(expect.any(String));
    expect(res.body.data_window.comp_season).toBe('9001_1');
    expect(res.body.attribution).toMatchObject({
      text: 'Data provided by StatsBomb',
      logo_required: true,
    });
    expect(Number.isNaN(Date.parse(res.body.generated_at))).toBe(false);
    expect(res.headers['cache-control']).toMatch(/no-store/);
  });

  it('gives four summary points and lists totals only for a player under 300 minutes', async () => {
    const res = await http().get(`/players/${ST}/report`).expect(200);
    const points = res.body.summary.points as { id: string; text: string }[];
    expect(points.map((p) => p.id)).toEqual(['type', 'stands_out', 'worry', 'certainty']);
    expect(points[0]!.text).toMatch(/^Striker at .+\. \d+ minutes in 2 matches, with /);
    expect(points[1]!.text).toMatch(/not enough football to rank/);
    expect(points[3]!.text).toMatch(/^Too little to judge\./);
    expect(res.body.facts).toEqual({
      np_goals: expect.any(Number),
      assists: expect.any(Number),
    });

    const card = (res.body.cards as Card[]).find((c) => c.id === 'report_metrics')!;
    expect(card.type).toBe('percentile_bars');
    expect(card.meta).toMatchObject({ position_group: 'ST', mode: 'totals' });
    expect(card.rows.map((r) => r['metric_id'])).toContain('npxg');
    for (const row of card.rows) {
      expect(row).toMatchObject({ percentile: null, percentile_lo: null, estimated: false });
      expect(row).not.toHaveProperty('reliable');
    }
  });

  it('prints touches for a centre-back and shots faced for a goalkeeper', async () => {
    const cb = (await http().get(`/players/${CB}/report`).expect(200)).body;
    expect((cb.cards as Card[]).find((c) => c.id === 'heatmap')?.has_data).toBe(true);
    expect(cb.failed_cards).toEqual([]);

    const gk = (await http().get(`/players/${GK}/report`).expect(200)).body;
    const cards = gk.cards as Card[];
    const faced = cards.find((c) => c.id === 'shots_faced')!;
    expect(faced.has_data).toBe(true);
    const prevented = cards
      .find((c) => c.id === 'report_metrics')!
      .rows.find((r) => r['metric_id'] === 'gk_goals_prevented')!;
    expect(prevented['sample']).toBe(faced.meta['total_rows']);
    expect(gk.facts).toEqual({ np_goals: null, assists: null });
    expect(gk.summary.points[3].text).toMatch(/one season, which is a small sample\.$/);
  });

  it('answers 404 for an unknown player', async () => {
    await http().get('/players/999999/report').expect(404);
  });
});

describe('position ratings', () => {
  let rated: INestApplication;
  beforeAll(async () => {
    rated = await createTestApp({ DUCKDB_PATH: await createRatingsDb() });
  });
  afterAll(async () => {
    await rated.close();
  });
  const cards = async (id: number) => {
    const res = await request(rated.getHttpServer()).get(`/players/${id}/dashboard`).expect(200);
    const dash = res.body as Dashboard;
    expect(dash.failed_charts).toEqual([]);
    return Object.fromEntries(dash.charts.map((c) => [c.id, c]));
  };

  it('returns the rating card with the score, rank, pool and stats', async () => {
    const { rating } = await cards(301);
    expect(rating!.kpis).toEqual([
      expect.objectContaining({
        rating_group: 'MID6',
        score: 90,
        rank: 1,
        pool_label: '4 holding midfielders',
      }),
    ]);
    expect(rating!.rows[0]).toMatchObject({ weight: 4, percentile: POOL });
  });

  it('gives both ranks to a player between roles and parts to a centre-back', async () => {
    expect((await cards(304))['rating']!.kpis.map((k) => k['rating_group'])).toEqual([
      'MID6',
      'MID8',
    ]);
    expect((await cards(201))['rating']!.kpis[0]!['parts']).toEqual([
      expect.objectContaining({ id: 'defending', score: 85 }),
      expect.objectContaining({ id: 'on_ball', score: 60 }),
    ]);
  });

  it('names the pool wherever a percentile comes from it, and the wider one elsewhere', async () => {
    const midfield = await cards(301);
    for (const id of ['radar', 'key_metrics_table']) {
      for (const row of midfield[id]!.rows)
        expect(row, id).toMatchObject({
          percentile: POOL,
          pool_size: 4,
          pool_label: '4 holding midfielders',
        });
      expect(midfield[id]!.caveats.join(' '), id).toContain('4 holding midfielders');
    }
    expect(midfield['key_metrics_table']!.rows[0]).not.toHaveProperty('percentile_lo');
    expect(midfield['aerials']!.caveats.join(' ')).toContain('against all midfielders');
    const back = await cards(201);
    expect(back['key_metrics_table']!.rows[0]).toMatchObject({
      pool_label: '3 centre-backs',
      percentile_lo: 30,
    });
    expect(back['aerials']!.caveats.join(' ')).not.toContain('against all midfielders');
  });

  it('says why a player has no rating and leaves the other cards on the position group', async () => {
    const short = await cards(306);
    expect(short['rating']!.empty_reason).toContain('900 minutes');
    expect(short['key_metrics_table']!.rows[0]).toMatchObject({ percentile: WIDE });
  });

  it('puts the rating on the report and marks its wider-pool table', async () => {
    const res = await request(rated.getHttpServer()).get('/players/301/report').expect(200);
    const report = res.body.cards as Card[];
    expect(report.find((c) => c.id === 'rating')?.has_data).toBe(true);
    expect(report.find((c) => c.id === 'report_metrics')!.caveats.join(' ')).toContain(
      'against all midfielders',
    );
  });
});
