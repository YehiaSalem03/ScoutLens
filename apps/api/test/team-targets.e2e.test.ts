import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DuckDbService, type Db } from '../src/data/duckdb.service';
import type { TeamCtx } from '../src/teams/context';
import { TeamsService } from '../src/teams/teams.service';
import { createSeededDb } from './seed-db';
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
