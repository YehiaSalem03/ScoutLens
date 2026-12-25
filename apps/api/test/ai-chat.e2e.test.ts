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

describe('POST /ai/chat card focus', () => {
  it('accepts a focus on every turn and reports the answer kind', async () => {
    const focus = {
      card_id: 'gd_bridge',
      title: 'Goal difference bridge',
      scope: { view: 'team', id: 3, comp: '2/27', window: 'season' },
    };
    const res = await http()
      .post('/ai/chat')
      .send({
        messages: [
          { role: 'user', content: 'Explain this card' },
          { role: 'assistant', content: 'It shows how the goal difference was built.' },
          { role: 'user', content: 'Why is finishing negative?' },
        ],
        focus,
      })
      .expect(200);
    expect(res.body.kind).toBe('data');
  });
});

describe('POST /ai/chat focus validation', () => {
  let strict: INestApplication;
  beforeAll(async () => {
    strict = await createTestApp({ AI_ENABLED: '1' });
  });
  afterAll(async () => {
    await strict.close();
  });
  const post = () => request(strict.getHttpServer()).post('/ai/chat');
  const messages = [{ role: 'user', content: 'Explain this card' }];

  it('400s on a malformed focus', async () => {
    await post()
      .send({ messages, focus: { card_id: 'has space', title: 'x', scope: { view: 'team' } } })
      .expect(400);
    await post()
      .send({ messages, focus: { card_id: 'a', title: '', scope: { view: 'team' } } })
      .expect(400);
    await post()
      .send({ messages, focus: { card_id: 'a', title: 'x', scope: { view: 'nowhere' } } })
      .expect(400);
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

/** Its own app, so these requests do not spend the other tests' per-minute limit. */
describe('POST /ai/chat page context', () => {
  let own: INestApplication;
  beforeAll(async () => {
    own = await createTestApp({ AI_ENABLED: '1' });
  });
  afterAll(async () => {
    await own.close();
  });

  it('accepts a match id for a replay page and up to three players for compare', async () => {
    const send = (context: Record<string, unknown>) =>
      request(own.getHttpServer())
        .post('/ai/chat')
        .send({ messages: [{ role: 'user', content: 'Who stood out?' }], context });
    await send({ view: 'replay', id: 5 }).expect(200);
    await send({ view: 'compare', ids: [90101, 90102, 90103] }).expect(200);
    await send({ view: 'compare', ids: [1, 2, 3, 4] }).expect(400);
  });
});
