import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb, ST_DIMS } from './seed-db';
import { createTestApp } from './test-app';

interface Role {
  comp_season: string;
  position_group: string;
  role_id: number;
  role_label: string;
  size: number;
  centroid: { metric_id: string; z: number }[];
  exemplars: { player_id: number; name: string; team_name: string | null }[];
}
interface Roles {
  comp_season: string | null;
  roles: Role[];
  empty_reason: string | null;
}

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ DUCKDB_PATH: await createSeededDb(2) });
});
afterAll(async () => {
  await app.close();
});
const get = (url: string) => request(app.getHttpServer()).get(url);

describe('GET /roles', () => {
  it('summarises each role of the competition-season: size, mean z profile and nearest members', async () => {
    const { body } = (await get('/roles?comp=9001_1').expect(200)) as { body: Roles };
    expect(body.empty_reason).toBeNull();
    // Keeper has no role, so only the ST role appears
    expect(body.roles).toHaveLength(1);
    const role = body.roles[0] as Role;
    expect(role).toMatchObject({
      position_group: 'ST',
      role_id: 1,
      role_label: 'Poacher',
      size: 3,
    });
    expect(role.centroid.map((c) => c.metric_id)).toEqual(ST_DIMS);
    const z = Object.fromEntries(role.centroid.map((c) => [c.metric_id, c.z]));
    // members (2,1,0), (4,2,0), (0,0,pressures 3): means 2, 1, 1
    expect(z).toMatchObject({ np_goals: 2, np_shots: 1, pressures: 1, xa: 0 });
    // distances to the mean: Target 1, Twin sqrt(6), Orthogonal 3
    expect(role.exemplars.map((e) => e.name)).toEqual(['Target', 'Twin', 'Orthogonal']);
    expect(role.exemplars[0]?.team_name).toBe('Team 10');
  });

  it('defaults to the competition-season with most profiles and filters by position group', async () => {
    const dflt = (await get('/roles').expect(200)).body as Roles;
    expect(dflt.comp_season).toBe('9001_1');
    const other = (await get('/roles?comp=9002_1').expect(200)).body as Roles;
    expect(other.roles.map((r) => [r.role_id, r.role_label, r.size])).toEqual([[2, 'Creator', 2]]);
    const gk = (await get('/roles?comp=9001_1&pos=GK').expect(200)).body as Roles;
    expect(gk.roles).toEqual([]);
    expect(gk.empty_reason).toMatch(/No roles are assigned/);
  });

  it('rejects an unknown position group', async () => {
    await get('/roles?pos=XX').expect(400);
  });
});
