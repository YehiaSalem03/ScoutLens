import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});
const get = (url: string) => request(app.getHttpServer()).get(url);

describe('GET /players/:id/pitch/creation', () => {
  it('returns the passes that led to a shot, marking the assist and the big chance', async () => {
    const card = (await get('/players/90109/pitch/creation').expect(200)).body as {
      id: string;
      type: string;
      rows: Record<string, unknown>[];
    };
    expect(card.id).toBe('chances_created');
    // One key pass in each of the two fixture matches, both leading to goals.
    expect(card.rows).toHaveLength(2);
    expect(card.rows[0]).toMatchObject({ is_assist: true, is_big_chance: false });
    expect(Object.keys(card.rows[0]!)).toEqual(
      expect.arrayContaining([
        'x',
        'y',
        'end_x',
        'end_y',
        'shot_xg',
        'is_assist',
        'is_big_chance',
        'minute',
        'match_id',
      ]),
    );
  });
});

describe('GET /players/:id/pitch/passes', () => {
  it('marks progressive passes now that the flag is stored on the event', async () => {
    const card = (await get('/players/90109/pitch/passes').expect(200)).body as {
      rows: { is_progressive: boolean }[];
    };
    expect(card.rows.some((r) => r.is_progressive)).toBe(true);
  });
});
