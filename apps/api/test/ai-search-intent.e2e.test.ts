import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

/** No provider key is configured, so the AI is the "off" path and the rules matcher answers. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ AI_ENABLED: '1' });
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());

describe('POST /ai/search-intent with no provider configured', () => {
  it('answers 200 with rules filters, source rules and available false', async () => {
    const res = await http()
      .post('/ai/search-intent')
      .send({ text: 'young ball-playing centre-back, left-footed' })
      .expect(200);
    expect(res.body).toMatchObject({
      source: 'rules',
      available: false,
      reason: 'No AI provider is configured.',
      refusal: null,
      unsupported: ['left footed'],
    });
    expect(res.body.filters).toMatchObject({
      pos: 'CB',
      archetype: 'ball-playing-centre-back',
      ageMax: 23,
      minMinutes: 900,
    });
    expect(res.body.filters.weights.length).toBeGreaterThan(0);
  });

  it('refuses a fee question with a fixed reply', async () => {
    const res = await http()
      .post('/ai/search-intent')
      .send({ text: 'striker with a low transfer fee' })
      .expect(200);
    expect(res.body.refusal).toMatch(/transfer fees/);
    expect(res.body.filters.pos).toBeNull();
  });

  it('400s on empty or over-long text', async () => {
    await http().post('/ai/search-intent').send({ text: '' }).expect(400);
    await http()
      .post('/ai/search-intent')
      .send({ text: 'x'.repeat(201) })
      .expect(400);
    await http().post('/ai/search-intent').send({}).expect(400);
  });

  it('throttles after ten requests a minute', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1)
      codes.push(
        (
          await http()
            .post('/ai/search-intent')
            .send({ text: `striker ${i}` })
        ).status,
      );
    expect(codes).toContain(429);
  });
});
