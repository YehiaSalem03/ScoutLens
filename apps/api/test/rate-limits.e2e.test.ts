import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

const PER_MINUTE = 'Too many requests in a short time. Wait a minute and try again.';
const perDay = (n: number) =>
  `You have reached the limit of ${n} AI questions a day. Try again tomorrow. Every figure and chart still works.`;

const CHAT = { messages: [{ role: 'user', content: 'Who are the best strikers?' }] };
const WHY = { view: 'team', id: 901, card_id: 'gd_bridge' };
const QUESTIONS: [string, object][] = [
  ['/ai/chat', CHAT],
  ['/ai/chat/stream', CHAT],
  ['/ai/investigate', { team_id: 901 }],
  ['/ai/why', WHY],
  ['/ai/search-intent', { text: 'young midfielders' }],
];

let app: INestApplication;
afterEach(async () => {
  await app.close();
});

const get = (ip?: string) => {
  const req = request(app.getHttpServer()).get('/meta');
  return ip ? req.set('X-Forwarded-For', ip) : req;
};
const post = (path: string, body: object, ip = '203.0.113.1') =>
  request(app.getHttpServer()).post(path).set('X-Forwarded-For', ip).send(body);

describe('the per-minute limit behind a proxy', () => {
  const env = {
    TRUST_PROXY: 'true',
    RATE_LIMIT_DEFAULT_PER_MIN: '2',
    RATE_LIMIT_SSR_PER_MIN: '4',
  };

  it("gives the web server's own requests their own, larger bucket", async () => {
    app = await createTestApp(env);
    for (let i = 0; i < 4; i++) await get().expect(200);
    const refused = await get().expect(429);
    expect(refused.body).toMatchObject({ message: PER_MINUTE });
    await get('203.0.113.1').expect(200);
  });

  it('counts each visitor address apart at the visitor limit', async () => {
    app = await createTestApp(env);
    await get('203.0.113.1').expect(200);
    await get('203.0.113.1').expect(200);
    await get('203.0.113.1').expect(429);
    await get('203.0.113.2').expect(200);
  });

  it('keeps one limit for everyone when there is no proxy', async () => {
    app = await createTestApp({ ...env, TRUST_PROXY: 'false' });
    await get().expect(200);
    await get().expect(200);
    await get().expect(429);
  });
});

describe('the daily AI question limit', () => {
  const env = (perDayLimit: number) => ({
    AI_ENABLED: '1',
    TRUST_PROXY: 'true',
    AI_QUESTIONS_PER_DAY_PER_IP: String(perDayLimit),
  });

  it('is one count per address across every AI question route', async () => {
    app = await createTestApp(env(QUESTIONS.length));
    for (const [path, body] of QUESTIONS) await post(path, body).expect(200);
    for (const [path, body] of QUESTIONS) {
      const refused = await post(path, body).expect(429);
      expect(refused.body).toMatchObject({ message: perDay(QUESTIONS.length) });
    }
    await post('/ai/chat', CHAT, '203.0.113.2').expect(200);
  });

  it('leaves card commentary and the data routes alone', async () => {
    app = await createTestApp(env(1));
    await post('/ai/chat', CHAT).expect(200);
    await post('/ai/chat', CHAT).expect(429);
    await post('/ai/narrate', WHY).expect(200);
    await get('203.0.113.1').expect(200);
  });

  it('does not apply while the AI is off, when answers cost nothing', async () => {
    app = await createTestApp({ ...env(1), AI_ENABLED: '0' });
    await post('/ai/search-intent', { text: 'young midfielders' }).expect(200);
    await post('/ai/search-intent', { text: 'young midfielders' }).expect(200);
  });

  it('does not spend a daily question on a per-minute refusal', async () => {
    // Chat allows six a minute, so the seventh is refused by the minute limit alone.
    app = await createTestApp(env(7));
    for (let i = 0; i < 6; i++) await post('/ai/chat', CHAT).expect(200);
    const tooFast = await post('/ai/chat', CHAT).expect(429);
    expect(tooFast.body).toMatchObject({ message: PER_MINUTE });
    await post('/ai/search-intent', { text: 'young midfielders' }).expect(200);
    const spent = await post('/ai/why', WHY).expect(429);
    expect(spent.body).toMatchObject({ message: perDay(7) });
  });
});
