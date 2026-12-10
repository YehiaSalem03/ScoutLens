import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

/** No provider key is configured, so this is the "AI off" path: the normal path, not an error. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ AI_ENABLED: '1' });
});
afterAll(async () => {
  await app.close();
});
const http = () => request(app.getHttpServer());

describe('POST /ai/chat with no provider configured', () => {
  it('answers 200 with available:false, a reason and a notice, and no model call', async () => {
    const res = await http()
      .post('/ai/chat')
      .send({
        messages: [{ role: 'user', content: 'Who are the best strikers?' }],
        context: { view: 'home' },
      })
      .expect(200);
    expect(res.body).toMatchObject({
      insight_source: 'deterministic',
      available: false,
      reason: 'No AI provider is configured.',
      evidenced: false,
      facts: [],
      tools_used: [],
      cards: [],
      rounds: 0,
    });
    expect(res.body.text).toContain('not available');
  });

  it('refuses a question the data cannot answer with a fixed reply', async () => {
    const res = await http()
      .post('/ai/chat')
      .send({ messages: [{ role: 'user', content: "What is the striker's transfer fee?" }] })
      .expect(200);
    expect(res.body.insight_source).toBe('deterministic');
    expect(res.body.text).toContain('holds no data on');
    expect(res.body.rounds).toBe(0);
  });

  it('accepts a persona and returns an empty follow-up list when nothing was cited', async () => {
    const res = await http()
      .post('/ai/chat')
      .send({
        messages: [{ role: 'user', content: 'How is the team doing?' }],
        persona: 'opposition',
      })
      .expect(200);
    expect(res.body.follow_ups).toEqual([]);
  });
});

/** A separate app: the chat route is throttled at 6 a minute and rejected bodies count too. */
describe('POST /ai/chat validation', () => {
  let strict: INestApplication;
  beforeAll(async () => {
    strict = await createTestApp({ AI_ENABLED: '1' });
  });
  afterAll(async () => {
    await strict.close();
  });
  const post = () => request(strict.getHttpServer()).post('/ai/chat');

  it('400s on a bad body: empty, more than six messages, last message not from the user, too long', async () => {
    const msg = (role: string, content = 'hi') => ({ role, content });
    await post().send({ messages: [] }).expect(400);
    await post()
      .send({ messages: Array.from({ length: 7 }, () => msg('user')) })
      .expect(400);
    await post()
      .send({ messages: [msg('user'), msg('assistant')] })
      .expect(400);
    await post()
      .send({ messages: [msg('user', 'x'.repeat(501))] })
      .expect(400);
    await post()
      .send({ messages: [msg('user')], context: { view: 'nowhere' } })
      .expect(400);
    await post()
      .send({ messages: [msg('user')], persona: 'pirate' })
      .expect(400);
  });
});
