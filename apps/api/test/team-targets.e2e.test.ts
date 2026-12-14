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

function targetsFor(teamId: number, group: Parameters<TeamCtx['targets']>[0], limit: number) {
  const service = app.get(TeamsService) as unknown as {
    context(db: Db, id: number, name: string, comp: string): TeamCtx;
  };
  return app
    .get(DuckDbService)
    .withConnection((db) => service.context(db, teamId, 'T', '9001_1').targets(group, limit));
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
