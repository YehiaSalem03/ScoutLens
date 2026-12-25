/** The chat's data tools against the same database and app as the page endpoints. */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataOutcome, Figure } from '../src/ai/agent/data/figures';
import { ScoutDataService } from '../src/ai/agent/data/scout-data.service';
import { createAnalystDb } from './seed-db';
import { createTestApp } from './test-app';

let app: INestApplication;
let data: ScoutDataService;

beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createAnalystDb() });
  data = app.get(ScoutDataService, { strict: false });
});
afterAll(async () => {
  await app.close();
});

const get = async (url: string) => (await request(app.getHttpServer()).get(url).expect(200)).body;

/* eslint-disable @typescript-eslint/no-explicit-any */
const body = (outcome: DataOutcome) => outcome.data as any;
const names = (outcome: DataOutcome) => body(outcome).players.map((p: any) => p.name);
const value = (f: Figure | null) => f?.value;

describe('rank_players', () => {
  it('ranks a mixed list by value, not by percentiles from different positions', async () => {
    const out = await data.rankPlayers({ metrics: ['np_goals'], limit: 8 });
    expect(names(out)).toEqual([
      'Twin Twain',
      'Sergio Agüero',
      'Target',
      'Orthogonal',
      'Midfield Man',
    ]);
    const midfielder = body(out).players[4].metrics.np_goals;
    expect(midfielder).toMatchObject({ value: 0.2, percentile: 99, band: 'excellent' });
  });

  it('puts the player who is good at every metric first', async () => {
    const out = await data.rankPlayers({ metrics: ['np_goals', 'xa'] });
    expect(names(out)[0]).toBe('Sergio Agüero');
  });

  it('orders by the season total, goals with penalties and finishing against xG', async () => {
    const totals = await data.rankPlayers({ metrics: ['np_goals'], order_by: 'season_total' });
    expect(value(body(totals).players[0].season_totals.np_goals)).toBeCloseTo(12);
    const goals = await data.rankPlayers({ metrics: ['goals'] });
    expect(names(goals)[0]).toBe('Target');
    expect(value(body(goals).players[0].season_totals.goals)).toBe(1);
    const finishing = await data.rankPlayers({ metrics: ['goals_minus_xg'] });
    expect(value(body(finishing).players[0].season_totals.goals_minus_xg)).toBeCloseTo(5);
  });

  it('keeps players under 900 minutes out by default', async () => {
    const out = await data.rankPlayers({ metrics: ['minutes' as never], limit: 8 }).catch((e) => e);
    expect(out.message).toContain('Unknown metric');
    const all = await data.rankPlayers({ metrics: ['goals'], order_by: 'minutes', limit: 8 });
    expect(names(all)).not.toContain('Luke Young');
    expect(value(body(all).minimum_minutes)).toBe(900);
  });

  it('ranks only similar players, with the scores of the Similar page', async () => {
    const out = await data.rankPlayers({ similar_to: 'Target' });
    const page = await get('/players/1/similar?limit=10');
    const scores = new Map(page.results.map((r: any) => [r.nickname ?? r.name, r.score]));
    expect(names(out).length).toBeGreaterThan(0);
    for (const p of body(out).players) expect(p.similarity.value).toBe(scores.get(p.name));
  });

  it('returns the candidates for an ambiguous team or player name', async () => {
    const out = await data.rankPlayers({ metrics: ['xa'], team: 'Team' });
    expect(body(out).ambiguous.candidates).toHaveLength(2);
  });
});

describe('player_report', () => {
  it('shows the figures the player pages show', async () => {
    const out = await data.playerReport({ name: 'target' });
    const header = await get('/players/1');
    expect(value(body(out).minutes)).toBe(header.minutes);
    expect(value(body(out).matches)).toBe(header.matches);
    expect(value(body(out).age)).toBe(header.age_at_start);
    const search = await get('/players/search?q=Target&sort=np_goals');
    const row = search.items[0].sort_metric;
    const goals = body(out).metric_groups.scoring.np_goals;
    expect(goals.value).toBe(row.per90);
    expect(goals.percentile).toBe(row.percentile);
  });

  it('divides each half of the season by the minutes played in it', async () => {
    const halves = body(await data.playerReport({ name: 'Target' })).season_halves;
    // One goal in two matches each half; the match without a metric row still counts.
    expect(value(halves.first_half.minutes)).toBe(180);
    expect(value(halves.first_half.np_goals)).toBeCloseTo(0.5);
    expect(value(halves.second_half.np_goals)).toBeCloseTo(0.5);
  });

  it('finds a player by surname without accents, and lists a shared surname', async () => {
    expect(body(await data.playerReport({ name: 'aguero' })).name).toBe('Sergio Agüero');
    const out = await data.playerReport({ name: 'Young' });
    expect(
      body(out)
        .ambiguous.candidates.map((c: any) => c.name)
        .sort(),
    ).toEqual(['Ashley Young', 'Luke Young']);
    expect(out.entities.filter((e) => e.kind === 'player')).toHaveLength(2);
    await expect(data.playerReport({ name: 'Nobody' })).rejects.toThrow('No player called');
  });
});

describe('team_report and rank_teams', () => {
  it('matches the table, the header and the goal difference bridge', async () => {
    const report = body(await data.teamReport({ name: 'Team 10' }));
    const table = await get('/teams');
    const row = table.rows.find((r: any) => r.team_id === 10);
    expect(value(report.results.league_position)).toBe(row.rank);
    expect(value(report.results.points)).toBe(row.pts);
    expect(value(report.results.expected_points.value)).toBe(row.xpts);
    expect(value(report.results.xg_for.value)).toBe(row.xg_for);
    expect(value(report.results.xg_against.value)).toBe(row.xg_against);
    const header = await get('/teams/10');
    expect(report.key_players.goals[0].value.value).toBe(header.glance.top_scorer.value);
    const bridge = (await get('/teams/10/dashboard')).charts.find((c: any) => c.id === 'gd_bridge');
    const bar = (key: string) => bridge.rows.find((r: any) => r.key === key).value;
    expect(report.drivers.own_finishing.goals.value).toBeCloseTo(bar('finishing'));
    expect(report.drivers.own_finishing.direction).toBe('in their favour');
    expect(report.drivers.goalkeeping_and_opponent_finishing.goals.value).toBeCloseTo(
      bar('goalkeeping_and_opposition_finishing'),
    );
    expect(report.drivers.goalkeeping_and_opponent_finishing.direction).toBe('against them');
    expect(report.drivers.own_finishing.goals.driver).toBe(true);
    expect(report.season_in_blocks).toHaveLength(1);
    expect(value(report.home_away.home.points)).toBe(3);
    expect(value(report.set_pieces.for.shots)).toBe(12);
    expect(report.formations[0].formation).toBe('4-4-2');
  });

  it('puts the lowest first where fewer is better', async () => {
    const out = body(await data.rankTeams({ measure: 'ppda' }));
    expect(out.best_first.map((r: any) => r.team)).toEqual(['Team 10', 'Team 11']);
    const against = body(await data.rankTeams({ measure: 'goals_against' }));
    expect(value(against.best_first[0].value)).toBe(3);
  });
});

describe('find_matches', () => {
  it('reads one match by id with the score and xG of the match page', async () => {
    const out = body(await data.findMatches({ match_id: 1 }));
    const [match] = out.matches;
    const detail = await get('/matches/1');
    const stats = await get('/matches/1/stats');
    expect(value(match.goals_for)).toBe(detail.home_score);
    expect(value(match.goals_against)).toBe(detail.away_score);
    expect(match.xg_for.value).toBeCloseTo(stats.teams.home.xg, 2);
    expect(match.xg_against.value).toBeCloseTo(stats.teams.away.xg, 2);
    expect(match.scorers.map((s: any) => s.name)).toEqual(['Target']);
    expect(match.best_by_vaep[0].name).toBe('Target');
    expect(value(out.totals.points)).toBe(3);
  });

  it('adds the totals up from the rows returned', async () => {
    const last = body(await data.findMatches({ team: 'Team 10', last_n: 2 }));
    expect(last.matches.map((m: any) => m.date)).toEqual(['16 January 2016', '2 April 2016']);
    expect(value(last.totals.goals_for)).toBe(3);
    expect(value(last.totals.xg_for)).toBeCloseTo(2.9);
    const all = body(await data.findMatches({ team: 'Team 10', opponent: 'Team 11' }));
    expect(all.matches).toHaveLength(4);
    expect(value(all.totals.points)).toBe(7);
  });
});
