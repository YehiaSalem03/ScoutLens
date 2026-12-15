import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { LlmClient } from '../src/ai/llm/llm-client';
import { AppModule } from '../src/app.module';
import { StreamRegistry } from '../src/common/stream-registry';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';
import { DATA_DIR } from './paths';
import { createTestApp } from './test-app';

const QUESTION = { messages: [{ role: 'user', content: 'Who are the best strikers?' }] };

function lines(text: string): Array<Record<string, unknown>> {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

/** A scripted model: each call takes the next step, and a step may wait on a gate first. */
function scriptedLlm(steps: Array<{ gate?: Promise<void>; calls?: boolean }>) {
  let calls = 0;
  const fake = {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    complete: async () => {
      const step = steps[calls];
      calls += 1;
      if (!step) throw new Error('no scripted reply');
      await step.gate;
      return {
        content: null,
        toolCalls: step.calls
          ? [{ id: `c${calls}`, name: 'search_players', arguments: JSON.stringify({ limit: 1 }) }]
          : [],
        usage: null,
        finishReason: 'stop',
        model: 'test',
        provider: 'groq',
        requestedModel: 'test',
        attempts: 1,
      };
    },
  };
  return { fake, count: () => calls };
}

async function appWith(fake: unknown): Promise<INestApplication> {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATA_DIR,
    DATA_SCOPE: 'fixture',
    LOG_LEVEL: 'silent',
    AI_ENABLED: '1',
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
    .overrideProvider(LlmClient)
    .useValue(fake)
    .compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app, env);
  await app.init();
  return app;
}

let app: INestApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('POST /ai/chat/stream with no provider configured', () => {
  it('streams a start line then one answer line that says the AI is off, and releases the stream', async () => {
    app = await createTestApp({ AI_ENABLED: '1' });
    const res = await request(app.getHttpServer())
      .post('/ai/chat/stream')
      .send(QUESTION)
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
    expect(events[1]?.['response']).toMatchObject({
      available: false,
      insight_source: 'deterministic',
      rounds: 0,
    });
    expect(app.get(StreamRegistry).count('chat')).toBe(0);
  });

  it('answers a malformed body with a plain 400, not a stream', async () => {
    app = await createTestApp({ AI_ENABLED: '1' });
    const res = await request(app.getHttpServer())
      .post('/ai/chat/stream')
      .send({ messages: [{ role: 'assistant', content: 'hi' }] })
      .expect(400);
    expect(res.headers['content-type']).not.toContain('ndjson');
  });

  it('is throttled per address, and the JSON route keeps working', async () => {
    app = await createTestApp({ AI_ENABLED: '1' });
    const go = () => request(app!.getHttpServer()).post('/ai/chat/stream').send(QUESTION);
    for (let i = 0; i < 6; i += 1) await go().expect(200);
    await go().expect(429);
    await request(app.getHttpServer()).post('/ai/chat').send(QUESTION).expect(200);
  });
});

describe('POST /ai/chat/stream with a scripted model', () => {
  it('sends the step events before the answer', async () => {
    const { fake } = scriptedLlm([{ calls: true }, {}]);
    app = await appWith(fake);
    const res = await request(app.getHttpServer())
      .post('/ai/chat/stream')
      .send(QUESTION)
      .expect(200);
    const types = lines(res.text).map((e) => e['type']);
    expect(types[0]).toBe('start');
    expect(types.at(-1)).toBe('answer');
    expect(types.indexOf('step')).toBeGreaterThan(0);
    expect(types.indexOf('step')).toBeLessThan(types.indexOf('answer'));
    const step = lines(res.text).find((e) => e['type'] === 'step');
    expect(step).toMatchObject({ n: 1, tool: 'search_players', ok: true });
  });

  it('stops spending model calls once the client closes the connection', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Round 1 runs a tool; round 2 waits on the gate, then runs another; a third would be a leak.
    const { fake, count } = scriptedLlm([{ calls: true }, { calls: true, gate }, {}]);
    app = await appWith(fake);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;

    await new Promise<void>((resolve, reject) => {
      const req = http.request(
        {
          port,
          method: 'POST',
          path: '/ai/chat/stream',
          headers: { 'content-type': 'application/json' },
        },
        (res) => {
          res.setEncoding('utf8');
          let seen = '';
          res.on('data', (chunk: string) => {
            seen += chunk;
            if (seen.includes('"type":"step"')) {
              req.destroy();
              resolve();
            }
          });
          res.on('error', () => undefined);
        },
      );
      req.on('error', () => undefined);
      req.on('timeout', () => reject(new Error('no step arrived')));
      req.setTimeout(10_000);
      req.write(JSON.stringify(QUESTION));
      req.end();
    });

    // Let the server see the close before the blocked model call returns.
    await new Promise((r) => setTimeout(r, 150));
    release();
    const registry = app.get(StreamRegistry);
    for (let i = 0; i < 50 && registry.count('chat') > 0; i += 1)
      await new Promise((r) => setTimeout(r, 40));
    expect(registry.count('chat')).toBe(0);
    expect(count()).toBe(2);
  });
});
