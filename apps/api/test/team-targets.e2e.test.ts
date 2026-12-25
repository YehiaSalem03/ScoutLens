import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DuckDbService, type Db } from '../src/data/duckdb.service';
import type { TeamCtx } from '../src/teams/context';
import { TeamsService } from '../src/teams/teams.service';
import { createSeededDb } from './seed-db';
import { createRatingsDb } from './seed-ratings';
import { createTestApp } from './test-app';

/** Seeded league 9001_1: strikers Target and Orthogonal play for team 10, Twin for team 11. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createSeededDb(1) });
});
afterAll(async () => {
  await app.close();
});

function withContext<T>(teamId: number, read: (ctx: TeamCtx) => Promise<T>): Promise<T> {
  const service = app.get(TeamsService) as unknown as {
    context(db: Db, id: number, name: string, comp: string): TeamCtx;
  };
  return app
    .get(DuckDbService)
    .withConnection((db) => read(service.context(db, teamId, 'T', '9001_1')));
}

function targetsFor(teamId: number, group: Parameters<TeamCtx['targets']>[0], limit: number) {
  return withContext(teamId, (ctx) => ctx.targets(group, limit));
}

describe('TeamCtx.targets', () => {
  it('lists players of other teams only, above the minutes bar, with team and role', async () => {
    const rows = await targetsFor(10, 'ST', 3);
    expect(rows).toEqual([
      {
        player_id: 2,
        name: 'Twin Twain',
        team: 'Team 11',
        weighted_percentile: 70,
        minutes: 2500,
        role_label: 'Poacher',
      },
    ]);
  });

  it('ranks by weighted percentile and honours the limit', async () => {
    const rows = await targetsFor(11, 'ST', 1);
    expect(rows.map((r) => r.name)).toEqual(['Target']);
  });

  it('is empty for a group nobody else plays', async () => {
    expect(await targetsFor(10, 'CB', 3)).toEqual([]);
  });
});

describe('TeamCtx.targetPool', () => {
  it("holds the same players as the targets, with the types' percentiles", async () => {
    const pool = await withContext(10, (ctx) => ctx.targetPool('ST'));
    expect(pool).toEqual([
      {
        player_id: 2,
        name: 'Twin Twain',
        team: 'Team 11',
        minutes: 2500,
        role_label: 'Poacher',
        percentiles: { np_goals: 70, np_shots: 70, npxg: 70, xa: 70, key_passes: 70 },
      },
    ]);
  });

  it('is empty for goalkeepers, who have no types', async () => {
    expect(await withContext(10, (ctx) => ctx.targetPool('GK'))).toEqual([]);
  });
});

describe('targets from the position ratings', () => {
  let rated: INestApplication;
  beforeAll(async () => {
    rated = await createTestApp({ DUCKDB_PATH: await createRatingsDb() });
  });
  afterAll(async () => {
    await rated.close();
  });

  interface Target {
    name: string;
    weighted_percentile: number;
    pool_label: string;
  }
  interface Row {
    position_group: string;
    targets: Target[];
    rating_lists?: { rating_group: string; players: Target[] }[];
    types: { players: { type_label: string }[] }[];
  }

  async function team() {
    const res = await request(rated.getHttpServer()).get('/teams/10/dashboard').expect(200);
    const charts = res.body.charts as { id: string; rows: unknown[] }[];
    const rows = (id: string) => charts.find((c) => c.id === id)!.rows;
    const position = (group: string) =>
      (rows('weak_positions') as Row[]).find((r) => r.position_group === group)!;
    return { position, actions: rows('actions') };
  }

  it('orders centre-backs by rating, from other teams only', async () => {
    const cb = (await team()).position('CB');
    // Dan Passer leads the equal average; Cole Stopper leads the rating.
    expect(cb.targets.map((t) => [t.name, t.weighted_percentile])).toEqual([
      ['Cole Stopper', 80],
      ['Dan Passer', 60],
    ]);
    expect(cb.rating_lists).toBeUndefined();
    expect(cb.types.length).toBeGreaterThan(0);
  });

  it('takes turns between the best 6s and 8s and returns both lists', async () => {
    const { position, actions } = await team();
    const mid = position('DM_CM');
    expect(mid.targets.map((t) => t.name)).toEqual(['Six One', 'Eight One', 'Six Two']);
    expect(mid.rating_lists!.map((l) => [l.rating_group, l.players.map((p) => p.name)])).toEqual([
      ['MID6', ['Six One', 'Six Two', 'Mixed Mo']],
      ['MID8', ['Eight One', 'Mixed Mo', 'Eight Two']],
    ]);
    expect(mid.targets[0]!.pool_label).toBe('4 holding midfielders');
    expect(JSON.stringify(actions)).toContain(
      'Target: Six One (Team 11), rated among 4 holding midfielders',
    );
  });
});
