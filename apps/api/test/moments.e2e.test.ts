import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { matchMomentsSchema, type MatchMoments } from '../src/moments/moments.schemas';
import { createTestApp } from './test-app';

/** Synthetic fixture A: match 9000001 is Alpha (901) 2-1 Beta (902). */
const URL = '/matches/9000001/moments';

describe('GET /matches/:id/moments', () => {
  let app: INestApplication;
  let body: MatchMoments;
  let etag: string;

  beforeAll(async () => {
    app = await createTestApp();
    const res = await request(app.getHttpServer()).get(URL).expect(200);
    body = matchMomentsSchema.parse(res.body);
    etag = String(res.headers.etag);
  });
  afterAll(async () => {
    await app.close();
  });

  it('lists the goals in match order with the running score', () => {
    const ids = body.moments.map((m) => m.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    const goals = body.moments.filter((m) => m.goal);
    expect(goals).toHaveLength(3);
    expect(goals.at(-1)!.score_after).toEqual({ home: 2, away: 1 });
  });

  it("ends each moment at its own shot, told in the attacking team's steps", () => {
    for (const m of body.moments) {
      expect(m.side).toBe(m.team_id === 901 ? 'home' : 'away');
      expect(m.steps.at(-1)!.actions.at(-1)).toMatchObject({ idx: m.id, kind: 'shot' });
      expect(m.tags.length).toBeGreaterThan(0);
    }
  });

  it('gives the players at the shot with their names', () => {
    const framed = body.moments.filter((m) => m.positions);
    expect(framed.length).toBeGreaterThan(0);
    for (const m of framed) {
      expect(m.positions!.filter((p) => p.keeper)).toHaveLength(1);
      expect(m.positions!.every((p) => p.player?.name)).toBe(true);
    }
  });

  it('is cached per data version', async () => {
    const res = await request(app.getHttpServer()).get(URL).expect(200);
    expect(res.headers['cache-control']).toContain('public');
    expect(res.headers['x-cache']).toBe('HIT');
    await request(app.getHttpServer()).get(URL).set('If-None-Match', etag).expect(304);
  });

  it('answers 404 for an unknown match and 400 for a bad id', async () => {
    await request(app.getHttpServer()).get('/matches/1/moments').expect(404);
    await request(app.getHttpServer()).get('/matches/abc/moments').expect(400);
  });

  it('answers 404 with the replay switched off, even to a browser holding a copy', async () => {
    const off = await createTestApp({ REPLAY_ENABLED: 'false' });
    try {
      await request(off.getHttpServer()).get(URL).expect(404);
      await request(off.getHttpServer()).get(URL).set('If-None-Match', etag).expect(404);
    } finally {
      await off.close();
    }
  });
});
