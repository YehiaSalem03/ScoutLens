import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

/** Synthetic fixture A (comp-season 9001_1): match 9000001 is Alpha (901) 2-1 Beta (902), gameweek 1. */
const MATCH = 9000001;

interface Team {
  goals: number;
  xg: number | null;
  npxg: number | null;
  shots: number;
  shots_on_target: number;
  big_chances: number;
  possession_pct: number | null;
  passes: number;
  pass_pct: number | null;
  final_third_passes: number;
  corners: number;
  fouls: number;
  yellow_cards: number;
  red_cards: number;
  offsides: number;
  saves: number;
  tackles_interceptions: number;
  xt: number | null;
}
interface PlayerStats {
  player_id: number;
  team_id: number;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  xg: number | null;
  xa: number | null;
  key_passes: number;
  passes: number;
  aerials_won: number;
  aerials_lost: number;
  counterpressures: number;
  progressive_passes: number;
  yellow_cards: number;
  red_cards: number;
  rating: number | null;
  rating_parts: { label: string; value: number }[];
}
interface Stats {
  teams: { home: Team; away: Team };
  players: PlayerStats[];
}

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
const get = (url: string) => request(app.getHttpServer()).get(url);

describe('match_week', () => {
  it('is on the list and the detail', async () => {
    const list = (await get('/matches?comp=9001_1').expect(200)).body as {
      match_id: number;
      match_week: number | null;
    }[];
    expect(list.map((m) => [m.match_id, m.match_week]).sort()).toEqual([
      [9000001, 1],
      [9000002, 2],
    ]);
    const detail = (await get(`/matches/${MATCH}`).expect(200)).body as { match_week: number };
    expect(detail.match_week).toBe(1);
  });
});

describe('GET /matches/:id/stats', () => {
  it('returns every contract field for both teams, matching the score and the cards', async () => {
    const { teams } = (await get(`/matches/${MATCH}/stats`).expect(200)).body as Stats;
    expect(Object.keys(teams.home).sort()).toEqual(
      [
        'goals',
        'xg',
        'npxg',
        'shots',
        'shots_on_target',
        'big_chances',
        'possession_pct',
        'passes',
        'pass_pct',
        'final_third_passes',
        'corners',
        'fouls',
        'yellow_cards',
        'red_cards',
        'offsides',
        'saves',
        'tackles_interceptions',
        'xt',
      ].sort(),
    );
    expect([teams.home.goals, teams.away.goals]).toEqual([2, 1]);
    // Home: a yellow and a second yellow (which is also a red); away: one straight red.
    expect([teams.home.yellow_cards, teams.home.red_cards]).toEqual([2, 1]);
    expect([teams.away.yellow_cards, teams.away.red_cards]).toEqual([0, 1]);
    expect([teams.home.fouls, teams.away.fouls]).toEqual([2, 1]);
    expect([teams.home.corners, teams.away.corners]).toEqual([2, 2]);
    expect(teams.home.shots).toBeGreaterThan(0);
    expect((teams.home.possession_pct ?? 0) + (teams.away.possession_pct ?? 0)).toBeCloseTo(100, 0);
    expect(teams.home.xg).toBeGreaterThan(0);
  });

  it('returns a row per lineup player with goals, assists, key passes and a rating', async () => {
    const { players } = (await get(`/matches/${MATCH}/stats`).expect(200)).body as Stats;
    expect(players.length).toBe(
      (
        (await get(`/matches/${MATCH}`).expect(200)).body as {
          lineups: { home: unknown[]; away: unknown[] };
        }
      ).lineups.home.length +
        ((await get(`/matches/${MATCH}`).expect(200)).body as { lineups: { away: unknown[] } })
          .lineups.away.length,
    );
    const scorer = players.find((p) => p.player_id === 90110)!;
    expect(scorer.goals).toBe(2);
    expect(scorer.shots).toBeGreaterThanOrEqual(2);
    const creator = players.find((p) => p.player_id === 90109)!;
    expect(creator.key_passes).toBe(1);
    expect(creator.assists).toBe(1);
    expect(creator.xa).toBeGreaterThan(0);
    const booked = players.find((p) => p.player_id === 90105)!;
    expect([booked.yellow_cards, booked.red_cards]).toEqual([2, 1]);
    // Goals across the player table equal the team goals (no own goals in this fixture).
    expect(players.filter((p) => p.team_id === 901).reduce((s, p) => s + p.goals, 0)).toBe(2);
  });

  it('builds every rating from parts that add up to it, and leaves short appearances unrated', async () => {
    const { players } = (await get(`/matches/${MATCH}/stats`).expect(200)).body as Stats;
    const rated = players.filter((p) => p.rating !== null);
    expect(rated.length).toBeGreaterThan(0);
    for (const p of rated) {
      expect(p.rating).toBeGreaterThanOrEqual(3);
      expect(p.rating).toBeLessThanOrEqual(10);
      const sum = p.rating_parts.reduce((s, x) => s + x.value, 0);
      expect(sum).toBeCloseTo(p.rating as number, 6);
    }
    for (const p of players.filter((x) => x.minutes < 10)) {
      expect(p.rating).toBeNull();
      expect(p.rating_parts).toEqual([]);
    }
  });

  it("counts aerials and counterpresses so a player's matches add up to his season totals", async () => {
    const matches = [9000001, 9000002];
    const stats = await Promise.all(
      matches.map(async (id) => (await get(`/matches/${id}/stats`).expect(200)).body as Stats),
    );
    const sum = (playerId: number, field: 'aerials_won' | 'aerials_lost' | 'counterpressures') =>
      stats.reduce(
        (s, st) => s + (st.players.find((p) => p.player_id === playerId)?.[field] ?? 0),
        0,
      );
    const season = async (playerId: number, chart: string, metric: string) => {
      const dash = (await get(`/players/${playerId}/dashboard`).expect(200)).body as {
        charts: { id: string; rows: Record<string, unknown>[] }[];
      };
      const row = dash.charts
        .find((c) => c.id === chart)!
        .rows.find((r) => r['metric_id'] === metric)!;
      return row['total'] as number;
    };
    // The left centre-back and the midfielder who presses (see players.e2e.test.ts).
    expect(sum(90104, 'aerials_won')).toBe(await season(90104, 'aerials', 'aerials_won'));
    expect(sum(90104, 'aerials_lost')).toBe(await season(90104, 'aerials', 'aerials_lost'));
    expect(sum(90106, 'counterpressures')).toBe(
      await season(90106, 'pressing', 'counterpressures'),
    );
    expect(sum(90104, 'aerials_won')).toBeGreaterThan(0);
    expect(sum(90106, 'counterpressures')).toBeGreaterThan(0);
  });

  it('404s for an unknown match and 400s for a bad id', async () => {
    await get('/matches/123/stats').expect(404);
    await get('/matches/abc/stats').expect(400);
  });
});
