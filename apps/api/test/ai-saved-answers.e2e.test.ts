/**
 * Saved answers and `ai:warm`, on the fixture database with the real model client and a fake
 * transport: no key is real and nothing leaves the machine.
 */
import 'reflect-metadata';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgentService } from '../src/ai/agent/agent.service';
import { SavedAnswers } from '../src/ai/agent/answer-store';
import type { LlmConfig } from '../src/ai/llm/config';
import { LlmClient } from '../src/ai/llm/llm-client';
import { LLM_CONFIG } from '../src/ai/llm/llm.module';
import type { TransportRequest, TransportResponse } from '../src/ai/llm/types';
import { UsageLedger } from '../src/ai/llm/usage-ledger';
import { AppModule } from '../src/app.module';
import { loadEnv } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { DuckDbService } from '../src/data/duckdb.service';
import { resolveComp } from '../src/ai/agent/data/resolve';
import {
  starterRequests,
  strongLeft,
  teamIds,
  warmAnswers,
  type WarmDeps,
} from '../src/scripts/ai-answers';
import { FIXTURE_DB } from './paths';

const ANSWER =
  '**Here is what the lookup shows.**\n- The season is covered as a whole.\nNext: Which side would you like to see?';
const STRONG = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
/** Per-minute windows wide enough that no test waits for one. */
const LIMITS = [...STRONG.map((m) => `${m}=1000/20`), 'gemini-3.5-flash-lite=1000/500'].join(',');

let dir: string;
const apps: INestApplication[] = [];
/** The model of every request that reached the transport. */
let calls: string[] = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'saved-answers-'));
  calls = [];
});
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  rmSync(dir, { recursive: true, force: true });
});

async function start(
  options: { down?: readonly string[]; env?: Record<string, string> } = {},
): Promise<INestApplication> {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATA_DIR: dir,
    DATA_SCOPE: 'fixture',
    DUCKDB_PATH: FIXTURE_DB,
    GEMINI_API_KEY_1: 'test-key-1',
    GEMINI_API_KEY_2: 'test-key-2',
    LLM_MODEL_LIMITS: LIMITS,
    LLM_MAX_RETRIES: '0',
    AI_SAVED_PAUSE: 'false',
    ...options.env,
  });
  const complete = async (req: TransportRequest): Promise<TransportResponse> => {
    calls.push(req.model);
    if (options.down?.includes(req.model))
      throw Object.assign(new Error('rate limited'), { status: 429 });
    return {
      content: req.tools ? 'DONE' : ANSWER,
      toolCalls: [],
      usage: null,
      finishReason: 'stop',
      model: req.model,
    };
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] })
    .overrideProvider(LlmClient)
    .useFactory({
      factory: (config: LlmConfig, ledger: UsageLedger) =>
        new LlmClient({ config, ledger, transportFactory: () => ({ complete }) }),
      inject: [LLM_CONFIG, UsageLedger],
    })
    .compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app, env);
  await app.init();
  apps.push(app);
  return app;
}

const body = (content: string) => ({
  messages: [{ role: 'user' as const, content }],
  context: { view: 'home' as const },
  persona: 'scouting' as const,
});
const post = (app: INestApplication, content: string) =>
  request(app.getHttpServer()).post('/ai/chat').send(body(content));

describe('a saved answer', () => {
  it('is given again with no model call, to the same question only', async () => {
    const app = await start();
    const first = await post(app, 'Who stands out up front?').expect(200);
    expect(first.body.insight_source).toBe('ai');
    expect(first.body.saved).toBeUndefined();
    const made = calls.length;
    expect(made).toBeGreaterThan(0);

    const again = await post(app, '  who stands out up FRONT ').expect(200);
    expect(again.body).toMatchObject({ saved: true, rounds: 0, text: first.body.text });
    expect(calls).toHaveLength(made);
    expect(readdirSync(join(dir, 'ai_answers'))).toHaveLength(1);

    const later = await request(app.getHttpServer())
      .post('/ai/chat')
      .send({
        messages: [
          { role: 'user', content: 'Who stands out up front?' },
          { role: 'assistant', content: first.body.text },
          { role: 'user', content: 'Who stands out up front?' },
        ],
      })
      .expect(200);
    expect(later.body.saved).toBeUndefined();
    expect(calls.length).toBeGreaterThan(made);
  });

  it('streams as one answer and survives a restart', async () => {
    await post(await start(), 'Who stands out up front?').expect(200);
    calls = [];
    const res = await request((await start()).getHttpServer())
      .post('/ai/chat/stream')
      .send(body('Who stands out up front?'))
      .expect(200);
    const events = res.text
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string; response?: { saved?: boolean } });
    expect(events.map((e) => e.type)).toEqual(['start', 'answer']);
    expect(events[1]?.response?.saved).toBe(true);
    expect(calls).toEqual([]);
  });

  it('costs none of the questions of the day', async () => {
    const app = await start({ env: { AI_QUESTIONS_PER_DAY_PER_IP: '2' } });
    await post(app, 'First question?').expect(200);
    await post(app, 'First question?').expect(200);
    await post(app, 'First question?').expect(200);
    await post(app, 'Second question?').expect(200);
    const refused = await post(app, 'Third question?').expect(429);
    expect(refused.body.message).toContain('2 AI questions a day');
    const still = await post(app, 'First question?').expect(200);
    expect(still.body.saved).toBe(true);
  });

  it.each([
    ['every strong model', STRONG],
    ['the one kept for its kind of question', ['gemini-3.8-flash']],
  ])('from a lighter model is kept while %s is busy, then replaced', async (_, down) => {
    const busy = await start({ down });
    await post(busy, 'Who stands out up front?').expect(200);
    const [light] = await busy.get(SavedAnswers).list();
    expect(light).toMatchObject({ light: true, model: 'gemini-3.5-flash-lite' });
    // Its strong lanes are resting, so the lighter answer is what there is.
    calls = [];
    const kept = await post(busy, 'Who stands out up front?').expect(200);
    expect(kept.body.saved).toBe(true);
    expect(calls).toEqual([]);

    const free = await start();
    const replaced = await post(free, 'Who stands out up front?').expect(200);
    expect(replaced.body.saved).toBeUndefined();
    const [strong] = await free.get(SavedAnswers).list();
    expect(strong?.light).toBe(false);
    expect(STRONG).toContain(strong?.model);
  });

  it('can be listed and forgotten', async () => {
    const app = await start();
    await post(app, 'Who stands out up front?').expect(200);
    const saved = app.get(SavedAnswers);
    const [entry] = await saved.list();
    expect(entry).toMatchObject({ question: 'Who stands out up front?', page: 'home' });
    expect(await saved.forget(entry?.id ?? '')).toBe(true);
    expect(await saved.list()).toEqual([]);
    const after = await post(app, 'Who stands out up front?').expect(200);
    expect(after.body.saved).toBeUndefined();
  });
});

describe('a suggested question', () => {
  const events = (text: string) =>
    text
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { type: string; response?: { saved?: boolean; text: string } });
  const names = (app: INestApplication) =>
    app.get(DuckDbService).withConnection((db) =>
      db.all<{ id: number; name: string }>(
        `SELECT DISTINCT s.player_id AS id, p.name FROM player_season s JOIN players p USING (player_id)
           WHERE p.name IS NOT NULL ORDER BY id LIMIT 1`,
      ),
    );

  it('is answered once for its page and for its name', async () => {
    const app = await start();
    const [player] = await names(app);
    const first = await request(app.getHttpServer())
      .post('/ai/chat')
      .send({
        messages: [{ role: 'user', content: 'How is this player doing this season?' }],
        context: { view: 'player', id: Number(player?.id) },
        persona: 'scouting',
      })
      .expect(200);
    expect(first.body.insight_source).toBe('ai');
    calls = [];
    const named = await post(app, `How is ${player?.name} playing?`).expect(200);
    expect(named.body).toMatchObject({ saved: true, text: first.body.text });
    expect(calls).toEqual([]);
  });

  it('keeps a checked investigation, and may be pressed more often than a live one', async () => {
    const app = await start();
    const duck = app.get(DuckDbService);
    const [team] = await teamIds(duck);
    const comp = await duck.withConnection((db) => resolveComp(db));
    // The team page names its season in every request; a request without it is the same one.
    const go = (extra: { comp?: string; question?: string | undefined } = { comp }) =>
      request(app.getHttpServer())
        .post('/ai/investigate')
        .send({ team_id: team, question: 'Where did the season change?', ...extra })
        .expect(200);
    const first = events((await go()).text).at(-1);
    expect(first?.response?.saved).toBeUndefined();
    calls = [];
    for (let i = 0; i < 4; i += 1) {
      const again = events((await go(i % 2 ? { question: undefined } : { comp })).text).at(-1);
      expect(again?.response).toMatchObject({ saved: true, text: first?.response?.text });
    }
    expect(calls).toEqual([]);
  });

  it('takes two to five seconds and shows the writing, as a live answer does', async () => {
    const app = await start({ env: { AI_SAVED_PAUSE: 'true' } });
    await post(app, 'Who stands out up front?').expect(200);
    const began = Date.now();
    const res = await request(app.getHttpServer())
      .post('/ai/chat/stream')
      .send(body('Who stands out up front?'))
      .expect(200);
    const took = Date.now() - began;
    expect(took).toBeGreaterThanOrEqual(1_950);
    expect(took).toBeLessThan(6_500);
    expect(events(res.text).map((e) => e.type)).toEqual(['start', 'writing', 'answer']);
    expect(events(res.text).at(-1)?.response?.saved).toBe(true);
  });
});

describe('ai:warm', () => {
  async function warmer(app: INestApplication) {
    const deps: WarmDeps = {
      agent: app.get(AgentService),
      saved: app.get(SavedAnswers),
      llm: app.get(LlmClient),
      ledger: app.get(UsageLedger),
      config: app.get<LlmConfig>(LLM_CONFIG),
      print: () => undefined,
      sleep: async () => undefined,
    };
    const teams = await teamIds(app.get(DuckDbService));
    return { deps, teams, requests: starterRequests(teams) };
  }

  it('prepares every starter as the web asks it, then has nothing left to do', async () => {
    const app = await start();
    const { deps, teams, requests } = await warmer(app);
    expect(teams.length).toBeGreaterThan(0);
    expect(requests).toHaveLength(12 + 3 * teams.length);

    const first = await warmAnswers(deps, requests);
    expect(first).toMatchObject({ saved: requests.length, ready: 0, stopped: null });
    calls = [];
    const second = await warmAnswers(deps, requests);
    expect(second).toMatchObject({ saved: 0, ready: requests.length });
    expect(calls).toEqual([]);

    const res = await request(app.getHttpServer())
      .post('/ai/chat')
      .send({
        messages: [{ role: 'user', content: 'Where is this team weakest?' }],
        context: { view: 'team', id: teams[0] },
        persona: 'opposition',
      })
      .expect(200);
    expect(res.body.saved).toBe(true);
  });

  it('stops while each key still has its reserve', async () => {
    const app = await start({
      env: {
        LLM_MODEL_LIMITS:
          'gemini-helium=1000/4,gemini-4-hydrogen=1000/2,gemini-3.8-flash=1000/2,gemini-3.5-flash-lite=1000/500',
      },
    });
    const { deps, requests } = await warmer(app);
    const summary = await warmAnswers(deps, requests);
    expect(summary.stopped).toContain('reserve');
    expect(summary.saved).toBeGreaterThan(0);
    expect(summary.saved).toBeLessThan(requests.length);
    for (const left of strongLeft(deps).values()) expect(left).toBeGreaterThanOrEqual(5);
  });

  it('leaves a lighter answer for later when no strong model comes free', async () => {
    const app = await start({ down: STRONG });
    const { deps, requests } = await warmer(app);
    const summary = await warmAnswers(deps, requests);
    // The first starter found the strong lanes refusing and was written by the lighter model.
    expect(summary).toMatchObject({ saved: 0, light: 1, stopped: 'no strong model is free' });
  });
});
