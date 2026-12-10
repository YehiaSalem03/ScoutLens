import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StreamRegistry } from '../src/common/stream-registry';
import { createTestApp } from './test-app';

const ALPHA = 901;

/** No provider key is configured: AI off is the normal path, and it is reported inside the stream. */
let app: INestApplication;
beforeAll(async () => {
  app = await createTestApp({ AI_ENABLED: '1' });
});
afterAll(async () => {
  await app.close();
});
const post = () => request(app.getHttpServer()).post('/ai/investigate');

function lines(text: string): Array<Record<string, unknown>> {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

describe('POST /ai/investigate', () => {
  it('streams NDJSON: a start line, then one answer line that says the AI is off, and releases the stream', async () => {
    const res = await post()
      .send({ team_id: ALPHA })
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.setEncoding('utf8');
        r.on('data', (c) => (data += c));
        r.on('end', () => cb(null, data));
      })
      .expect(200);
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    expect(res.headers['cache-control']).toBe('no-store');
    const events = lines(res.body as string);
    expect(events.map((e) => e['type'])).toEqual(['start', 'answer']);
    expect(events[0]).toMatchObject({ team_id: ALPHA });
    expect(events[1]?.['response']).toMatchObject({
      available: false,
      insight_source: 'deterministic',
      rounds: 0,
    });
    expect(app.get(StreamRegistry).count('investigate')).toBe(0);
  });

  it('refuses an out-of-scope question inside the stream, with no model call', async () => {
    const res = await post()
      .send({ team_id: ALPHA, question: 'What is the transfer fee budget?' })
      .expect(200);
    const events = lines(res.text);
    expect(events.at(-1)).toMatchObject({ type: 'answer', response: { rounds: 0 } });
  });

  it('is throttled at two a minute per address, and the third request is a 429', async () => {
    const fresh = await createTestApp({ AI_ENABLED: '1' });
    try {
      const go = () =>
        request(fresh.getHttpServer()).post('/ai/investigate').send({ team_id: ALPHA });
      await go().expect(200);
      await go().expect(200);
      await go().expect(429);
    } finally {
      await fresh.close();
    }
  });
});

/** A fresh app per case: the route allows two requests a minute and rejected bodies count too. */
describe('POST /ai/investigate before the stream starts', () => {
  it.each([
    [{ team_id: 999999 }, 404],
    [{ team_id: 'x' }, 400],
    [{ team_id: ALPHA, question: 'x'.repeat(501) }, 400],
  ])('answers %j with a plain %i, not a stream', async (body, status) => {
    const fresh = await createTestApp({ AI_ENABLED: '1' });
    try {
      const res = await request(fresh.getHttpServer())
        .post('/ai/investigate')
        .send(body)
        .expect(status);
      expect(res.headers['content-type']).not.toContain('ndjson');
    } finally {
      await fresh.close();
    }
  });
});
