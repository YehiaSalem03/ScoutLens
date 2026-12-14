import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeededDb } from './seed-db';
import { createTestApp } from './test-app';

/** Seeded league 9001_1: Target (id 1) and Twin (id 2) are strikers. No provider key, so AI is off. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ AI_ENABLED: '1', DUCKDB_PATH: await createSeededDb(1) });
});
afterAll(async () => {
  await app.close();
});
const narrate = (body: Record<string, unknown>) =>
  request(app.getHttpServer()).post('/ai/narrate').send(body);

describe('POST /ai/narrate on the compare view', () => {
  it('serves the computed leaders sentence and lists figures named after each player', async () => {
    const res = await narrate({
      view: 'compare',
      id: 1,
      ids: '1,2',
      comp: '9001_1',
      card_id: 'metric_table',
    }).expect(200);
    expect(res.body.insight_source).toBe('deterministic');
    expect(res.body.text).toBe(
      'Twin Twain leads 1; Target leads 0 of 1 metric with a clear leader.',
    );
    const labels = (res.body.considered as { label: string }[]).map((c) => c.label);
    expect(labels).toContain('Non-penalty goals, Target');
    expect(labels).toContain('Non-penalty goals, Twin Twain');
  });

  it('narrates the radar from its series', async () => {
    const res = await narrate({
      view: 'compare',
      id: 1,
      ids: '1,2',
      comp: '9001_1',
      card_id: 'radar_overlay',
    }).expect(200);
    expect(res.body.text).toContain('Widest gap');
    expect(res.body.considered.length).toBeGreaterThan(0);
  });

  it('rejects a compare request without ids, or whose ids do not start with id', async () => {
    await narrate({ view: 'compare', id: 1, card_id: 'metric_table' }).expect(400);
    await narrate({ view: 'compare', id: 2, ids: '1,2', card_id: 'metric_table' }).expect(400);
    await narrate({ view: 'compare', id: 1, ids: '1,1', card_id: 'metric_table' }).expect(400);
    await narrate({ view: 'compare', id: 1, ids: '1', card_id: 'metric_table' }).expect(400);
  });

  it('404s on an unknown compare card', async () => {
    await narrate({ view: 'compare', id: 1, ids: '1,2', comp: '9001_1', card_id: 'nope' }).expect(
      404,
    );
  });
});
