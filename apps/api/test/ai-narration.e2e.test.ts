import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

/** Synthetic fixture A (comp-season 9001_1): team 901 is Alpha. No provider key is configured, so AI is the "off" path. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ AI_ENABLED: '1' });
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());

describe('POST /ai/narrate with no provider configured', () => {
  it('answers 200 with the computed insight, available:false and a reason', async () => {
    const dash = await http().get('/teams/901/dashboard').expect(200);
    const card = (dash.body.charts as { id: string; insight: string; has_data: boolean }[]).find(
      (c) => c.has_data && c.insight,
    );
    expect(card).toBeDefined();
    const res = await http()
      .post('/ai/narrate')
      .send({ view: 'team', id: 901, card_id: card!.id })
      .expect(200);
    expect(res.body).toMatchObject({
      card_id: card!.id,
      insight_source: 'deterministic',
      text: card!.insight,
      available: false,
      evidenced: false,
      facts: [],
    });
    expect(res.body.reason).toBe('No AI provider is configured.');
  });

  it('carries sentences, considered sources and a confidence on the computed fallback too', async () => {
    const res = await http()
      .post('/ai/narrate')
      .send({ view: 'team', id: 901, card_id: 'gd_bridge' })
      .expect(200);
    expect(res.body.sentences.length).toBeGreaterThan(0);
    expect(res.body.sentences.map((s: { text: string }) => s.text).join(' ')).toBe(res.body.text);
    for (const s of res.body.sentences as { fact_ids: string[] }[]) expect(s.fact_ids).toEqual([]);
    expect(res.body.considered.length).toBeGreaterThan(0);
    expect(res.body.considered.length).toBeLessThanOrEqual(12);
    expect(res.body.considered[0]).toEqual({
      id: expect.any(String),
      label: expect.any(String),
      display: expect.any(String),
    });
    expect(['ok', 'low_sample', 'not_rated']).toContain(res.body.confidence);
    expect(res.body.confidence_reason).toEqual(expect.any(String));
  });

  it('answers ask-why with the evidence-pack template and no model call', async () => {
    const res = await http()
      .post('/ai/why')
      .send({ view: 'team', id: 901, card_id: 'gd_bridge', question: 'why is it high?' })
      .expect(200);
    expect(res.body).toMatchObject({
      card_id: 'gd_bridge',
      insight_source: 'deterministic',
      available: false,
    });
    expect(res.body.text).toContain('the largest contributors were');
  });

  it('404s on an unknown card and 400s on a bad body', async () => {
    await http().post('/ai/narrate').send({ view: 'team', id: 901, card_id: 'nope' }).expect(404);
    await http().post('/ai/narrate').send({ view: 'club', id: 901, card_id: 'x' }).expect(400);
    await http()
      .post('/ai/why')
      .send({ view: 'team', id: 901, card_id: 'gd_bridge', question: 'x'.repeat(501) })
      .expect(400);
  });
});
