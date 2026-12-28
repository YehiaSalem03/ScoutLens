import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LlmConfig } from './config';
import { LlmClient, type TransportFactory } from './llm-client';
import type { LaneLimit, LlmRole, LlmTransport, ModelRef, TransportResponse } from './types';
import { LlmUnavailableError, modelKey } from './types';
import { UsageLedger } from './usage-ledger';

// Fake keys: the tests prove these strings never reach a log, a ledger line or an error.
const KEYS = {
  a: 'fake-key-AAAA',
  b: 'fake-key-BBBB',
  c: 'fake-key-CCCC',
  d: 'fake-key-DDDD',
  e: 'fake-key-EEEE',
  f: 'fake-key-FFFF',
  groq: 'fake-key-GROQ',
};
const GEMINI_KEYS = [KEYS.a, KEYS.b, KEYS.c, KEYS.d, KEYS.e, KEYS.f];

const HELIUM: ModelRef = { provider: 'gemini', model: 'gemini-helium' };
const LITE: ModelRef = { provider: 'gemini', model: 'gemini-3.5-flash-lite' };
const QWEN: ModelRef = { provider: 'groq', model: 'qwen/qwen3.8-27b' };

const ok = (content: string): TransportResponse => ({
  content,
  toolCalls: [],
  usage: { inputTokens: 100, outputTokens: 20, cachedInputTokens: 0 },
  finishReason: 'stop',
  model: 'm',
});
const rateLimited = (retryAfterSeconds = 30) =>
  Object.assign(new Error('Rate limit reached'), {
    status: 429,
    headers: new Headers({ 'retry-after': String(retryAfterSeconds) }),
  });

const lane = (perMinute: number | null = null, perDay = 100): LaneLimit => ({
  perMinute,
  perDay,
  tokensPerDay: null,
  stopFraction: 1,
});
const limits = (perMinute: number | null = null, perDay = 100): LlmConfig['limits'] => ({
  [modelKey(HELIUM)]: lane(perMinute, perDay),
  [modelKey(LITE)]: lane(perMinute, perDay),
  [modelKey(QWEN)]: lane(),
});

/** `keys` Gemini keys and one Groq key; lookup asks Flash-Lite, writing asks Helium first. */
function config(over: Partial<LlmConfig> = {}, keys = 3): LlmConfig {
  return {
    enabled: true,
    providers: [
      { id: 'groq', apiKey: KEYS.groq, baseURL: 'https://groq.test/v1' },
      {
        id: 'gemini',
        apiKey: KEYS.a,
        keys: GEMINI_KEYS.slice(0, keys).map((apiKey, i) => ({ slot: `gemini#${i + 1}`, apiKey })),
        baseURL: 'https://gem.test/',
      },
    ],
    models: { lookup: [LITE, QWEN], write: [HELIUM, LITE, QWEN], narrate: [QWEN] },
    timeoutMs: 5000,
    maxRetries: 2,
    ledgerDir: null,
    limits: limits(),
    dailyBudgetUsd: 0,
    breaker: { failureThreshold: 3, openMs: 300_000 },
    ...over,
  };
}

/** Lookup and writing on Gemini only, so there is nothing to hand over to. */
const geminiOnly = (over: Partial<LlmConfig> = {}) =>
  config({ models: { lookup: [LITE], write: [HELIUM], narrate: [LITE] }, ...over });

type Run = LlmTransport['complete'];

const START = Date.parse('2026-12-08T10:00:00Z');

/**
 * Transports are told apart by the key they were built with. `calls` lists the keys used, in
 * order; a key with no mock answers.
 */
function setup(byKey: Record<string, Run> = {}, cfg: LlmConfig = config(), start = START) {
  const lines: string[] = [];
  const warnings: string[] = [];
  const calls: string[] = [];
  let t = start;
  const ledger = new UsageLedger({
    dir: cfg.ledgerDir,
    limits: cfg.limits,
    slots: cfg.providers.flatMap((p) => p.keys?.map((k) => k.slot) ?? [p.id]),
    now: () => new Date(t),
    stdout: (l) => lines.push(l),
  });
  const factory: TransportFactory = (p) => ({
    complete: async (req) => {
      calls.push(p.apiKey);
      const run = byKey[p.apiKey];
      return run ? run(req) : ok('x');
    },
  });
  const client = new LlmClient({
    config: cfg,
    ledger,
    transportFactory: factory,
    sleep: async (ms) => {
      t += ms;
    },
    now: () => t,
    logger: { warn: (m) => warnings.push(m) },
  });
  return {
    client,
    ledger,
    lines,
    warnings,
    calls,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

const msgs = [{ role: 'user' as const, content: 'hi' }];
const ask = (client: LlmClient, role: LlmRole = 'lookup') =>
  client.complete({ kind: 'chat', role, messages: msgs });
const times = async (n: number, client: LlmClient, role: LlmRole = 'lookup') => {
  for (let i = 0; i < n; i++) await ask(client, role);
};
/** Uses up a lane's day in the ledger. */
function spend(ledger: UsageLedger, slot: string, model: string, n: number) {
  for (let i = 0; i < n; i++) {
    ledger.record({
      kind: 'chat',
      provider: 'gemini',
      slot,
      model,
      priced: true,
      freeTier: true,
      inputTokens: 1,
      outputTokens: 1,
      cachedInputTokens: 0,
      costInputUsd: 0,
      costOutputUsd: 0,
      costUsd: 0,
      rates: { input_per_1m: 0, output_per_1m: 0 },
    });
  }
}

describe('key rotation', () => {
  it.each([1, 2, 3, 5, 6])('takes %i keys in strict turn over thirteen requests', async (n) => {
    const { client, calls } = setup({}, config({}, n));
    await times(13, client);
    expect(calls).toEqual(Array.from({ length: 13 }, (_, i) => GEMINI_KEYS[i % n]));
  });

  it('moves the turn past the key that answered, so no neighbour answers twice', async () => {
    let failing = true;
    const { client, calls, advance } = setup({
      [KEYS.b]: async () => {
        if (failing) throw rateLimited(30);
        return ok('b');
      },
    });
    await times(3, client); // a, then b refuses and c answers, then a again
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c, KEYS.a]);
    calls.length = 0;
    await times(3, client); // b is resting
    expect(calls).toEqual([KEYS.c, KEYS.a, KEYS.c]);
    failing = false;
    advance(31_000);
    calls.length = 0;
    await times(3, client);
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c]);
  });

  it('keeps the order 1, 3, 1, 3 while key 2 is spent, and takes it back after its reset', async () => {
    const { client, ledger, calls, advance } = setup({}, config({ limits: limits(null, 5) }));
    await ask(client); // key 1
    spend(ledger, 'gemini#2', LITE.model, 5);
    calls.length = 0;
    await times(4, client);
    expect(calls).toEqual([KEYS.c, KEYS.a, KEYS.c, KEYS.a]);
    advance(22 * 3_600_000); // past midnight Pacific
    calls.length = 0;
    await times(3, client);
    expect(calls).toEqual([KEYS.b, KEYS.c, KEYS.a]);
  });

  it('keeps a separate turn for each model', async () => {
    const { client, calls } = setup();
    await ask(client, 'lookup');
    await ask(client, 'write');
    await ask(client, 'lookup');
    await ask(client, 'write');
    expect(calls).toEqual([KEYS.a, KEYS.a, KEYS.b, KEYS.b]);
  });

  it('gives requests sent at the same moment different keys', async () => {
    const { client, calls } = setup();
    await Promise.all([ask(client), ask(client), ask(client)]);
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c]);
  });

  describe('after a restart', () => {
    let dir: string | null = null;
    afterEach(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it('starts after the key each model used last, read from the ledger', async () => {
      dir = mkdtempSync(join(tmpdir(), 'turns-'));
      const cfg = config({ ledgerDir: dir });
      const first = setup({}, cfg);
      await times(2, first.client, 'lookup');
      await times(1, first.client, 'write');
      const second = setup({}, cfg);
      await ask(second.client, 'lookup');
      await ask(second.client, 'write');
      expect(second.calls).toEqual([KEYS.c, KEYS.b]);
    });
  });
});

describe('a refused or spent lane', () => {
  it('hands to the next key at once, before the next model', async () => {
    const groq = vi.fn(async () => ok('groq'));
    const { client, calls } = setup({
      [KEYS.a]: async () => {
        throw rateLimited();
      },
      [KEYS.groq]: groq,
    });
    const res = await ask(client);
    expect(res).toMatchObject({ provider: 'gemini', slot: 'gemini#2' });
    expect(calls).toEqual([KEYS.a, KEYS.b]);
    expect(groq).not.toHaveBeenCalled();
  });

  it('falls to the next model when every key of one is out', async () => {
    const refuseHelium: Run = async (req) => {
      if (req.model === HELIUM.model) throw rateLimited();
      return ok('lite');
    };
    const { client, calls } = setup({
      [KEYS.a]: refuseHelium,
      [KEYS.b]: refuseHelium,
      [KEYS.c]: refuseHelium,
    });
    const res = await ask(client, 'write');
    expect(res).toMatchObject({ requestedModel: LITE.model, slot: 'gemini#1' });
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c, KEYS.a]);
  });

  it("leaves a key's other model usable after a daily 429", async () => {
    const daily = Object.assign(new Error('Quota exceeded'), {
      status: 429,
      error: {
        details: [
          { violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] },
          { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '26278s' },
        ],
      },
    });
    const { client, calls, advance } = setup(
      {
        [KEYS.a]: async (req) => {
          if (req.model === HELIUM.model) throw daily;
          return ok('a');
        },
      },
      geminiOnly({ providers: [config({}, 1).providers[1]!] }),
    );
    await ask(client, 'write').catch(() => {});
    calls.length = 0;
    expect((await ask(client, 'lookup')).slot).toBe('gemini#1');
    expect(client.spentForDay('gemini#1', HELIUM.model)).toBe(true);
    // Rested until the time Google gave, not until the next minute or midnight UTC.
    advance(26_000_000);
    await expect(ask(client, 'write')).rejects.toMatchObject({ code: 'budget' });
    expect(calls).toEqual([KEYS.a]);
    advance(279_000);
    await ask(client, 'write').catch(() => {});
    expect(calls).toEqual([KEYS.a, KEYS.a]);
  });

  it('rests past midnight UTC when the provider says so, and reports the budget as used', async () => {
    const daily = Object.assign(new Error('Rate limit reached on requests per day (RPD)'), {
      status: 429,
      headers: new Headers({ 'retry-after': '7200' }),
    });
    const fail = async () => {
      throw daily;
    };
    const { client, advance, calls } = setup(
      { [KEYS.a]: fail, [KEYS.b]: fail, [KEYS.c]: fail },
      geminiOnly(),
      Date.parse('2026-12-08T23:00:00Z'),
    );
    await ask(client).catch(() => {});
    advance(3_700_000); // 00:01 UTC
    calls.length = 0;
    await expect(ask(client)).rejects.toMatchObject({ code: 'budget' });
    expect(calls).toEqual([]);
    expect(client.availability().available).toBe(true); // Helium has not been tried
  });

  it('rests a lane for about a minute on a per-minute 429 that names no wait', async () => {
    let failing = true;
    const { client, calls, advance } = setup(
      {
        [KEYS.a]: async () => {
          if (failing) throw Object.assign(new Error('Too many requests'), { status: 429 });
          return ok('a');
        },
      },
      geminiOnly({ maxRetries: 0 }),
    );
    await ask(client); // a refuses, b answers
    failing = false;
    advance(55_000);
    await times(2, client); // c, then b: a still resting
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c, KEYS.b]);
    advance(6_000);
    calls.length = 0;
    await times(2, client);
    expect(calls).toEqual([KEYS.c, KEYS.a]);
  });

  it('paces each lane at its per-minute limit: once all are full the next model takes over', async () => {
    const { client } = setup({}, config({ limits: limits(2) }));
    for (let i = 0; i < 6; i++) expect((await ask(client)).provider).toBe('gemini'); // 2 per key
    expect((await ask(client)).provider).toBe('groq');
  });

  it('with nothing to hand over to and every key inside its window, refuses instead of hanging', async () => {
    const { client, calls } = setup({}, geminiOnly({ limits: limits(1) }));
    await times(3, client);
    calls.length = 0;
    // The window is 60s and the most a request waits is 40s.
    const err = await ask(client).catch((e: unknown) => e);
    expect((err as LlmUnavailableError).code).toBe('rate_limited');
    expect(calls).toEqual([]);
  });

  it('refuses with rate_limited when the only keys rest for longer than it will wait', async () => {
    const fail = async () => {
      throw rateLimited(120);
    };
    const { client } = setup({ [KEYS.a]: fail, [KEYS.b]: fail, [KEYS.c]: fail }, geminiOnly());
    await ask(client).catch(() => {}); // all three 429 and rest
    const err = await ask(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect((err as LlmUnavailableError).code).toBe('rate_limited');
  });

  it('keeps breakers per lane, and reports a group as open only when all of it is', async () => {
    const boom = async () => {
      throw Object.assign(new Error('server error'), { status: 500 });
    };
    const { client } = setup(
      { [KEYS.a]: boom },
      config({ maxRetries: 0, breaker: { failureThreshold: 1, openMs: 300_000 } }),
    );
    await ask(client); // a fails (opens), b answers
    expect(client.breakerState(`gemini#1|${LITE.model}`)).toBe('open');
    expect(client.breakerState(`gemini#1|${HELIUM.model}`)).toBe('closed');
    expect(client.breakerState(`gemini#2|${LITE.model}`)).toBe('closed');
    expect(client.breakerState('gemini')).toBe('closed');
  });

  it('never lets a key reach a log line, the ledger or an error', async () => {
    const fail = async () => {
      throw rateLimited();
    };
    const { client, lines, warnings, ledger } = setup({ [KEYS.a]: fail });
    await ask(client);
    const err = await ask(client).catch((e: unknown) => e);
    const everything = JSON.stringify([lines, warnings, ledger.snapshot(), String(err)]);
    for (const key of Object.values(KEYS)) expect(everything).not.toContain(key);
    expect(lines.some((l) => l.includes('"slot":"gemini#2"'))).toBe(true);
  });
});

describe('Groq keys', () => {
  it('take turns, and one at its limit hands over to the next at once', async () => {
    const names = [KEYS.a, KEYS.b, KEYS.c, KEYS.d];
    const base = config();
    const groq = {
      id: 'groq' as const,
      apiKey: KEYS.a,
      keys: names.map((apiKey, i) => ({ slot: `groq#${i + 1}`, apiKey })),
      baseURL: 'https://groq.test/v1',
    };
    const full: Run = async () => {
      throw rateLimited();
    };
    const { client, calls } = setup(
      { [KEYS.b]: full },
      { ...base, providers: [groq], models: { ...base.models, write: [QWEN] } },
    );
    const slots: string[] = [];
    for (let i = 0; i < 5; i += 1)
      slots.push(
        (await client.complete({ kind: 'chat', role: 'write', messages: msgs, budgetMs: 20_000 }))
          .slot,
      );
    expect(slots).toEqual(['groq#1', 'groq#3', 'groq#4', 'groq#1', 'groq#3']);
    // The full key is asked once, then rests.
    expect(calls.filter((key) => key === KEYS.b)).toHaveLength(1);
  });
});

describe('a request with a time budget', () => {
  const write = (client: LlmClient, budgetMs?: number) =>
    client.complete({
      kind: 'chat',
      role: 'write',
      messages: msgs,
      ...(budgetMs === undefined ? {} : { budgetMs }),
    });
  const overloaded = () => Object.assign(new Error('high demand'), { status: 503 });

  it('gives each request only the time that is left', async () => {
    const seen: Array<[string, number]> = [];
    const run: Run = async (req) => {
      seen.push([req.model, req.timeoutMs]);
      return ok('x');
    };
    const { client } = setup({ [KEYS.a]: run });
    await write(client, 2_000);
    expect(seen).toEqual([[HELIUM.model, 2_000]]);
  });

  it('stops a slow model before asking the next, one request each', async () => {
    const seen: Array<[string, number]> = [];
    let advance = (_ms: number) => {};
    const run: Run = async (req) => {
      seen.push([req.model, req.timeoutMs]);
      if (req.model !== HELIUM.model) return ok('x');
      advance(req.timeoutMs);
      throw new Error('Request timed out.');
    };
    const keys = { [KEYS.a]: run, [KEYS.b]: run, [KEYS.c]: run };
    const s = setup(keys, { ...config(), timeoutMs: 60_000 });
    advance = s.advance;
    const ask = () =>
      s.client.complete({
        kind: 'chat',
        role: 'write',
        messages: msgs,
        budgetMs: 35_000,
        modelMs: 20_000,
      });
    await ask();
    expect(seen).toEqual([
      [HELIUM.model, 20_000],
      [LITE.model, 15_000],
    ]);
    // The next question does not wait on it again straight away.
    await ask();
    expect(seen.at(-1)?.[0]).toBe(LITE.model);
    expect(seen).toHaveLength(3);
  });

  it('does not start a model it would have to cut off', async () => {
    let advance = (_ms: number) => {};
    const s = setup({
      [KEYS.a]: async () => {
        advance(15_000);
        throw new Error('Request timed out.');
      },
    });
    advance = s.advance;
    await expect(write(s.client, 20_000)).rejects.toThrow(/timed out/);
    expect(s.calls).toEqual([KEYS.a]);
  });

  it('never locks a strong model out for being slow or full', async () => {
    let up = false;
    const run: Run = async (req) => {
      if (up || req.model === LITE.model) return ok(req.model);
      throw Object.assign(new Error('overloaded'), { status: 503 });
    };
    const { client, advance } = setup({ [KEYS.a]: run }, config({}, 1));
    for (let i = 0; i < 4; i += 1) {
      expect((await write(client, 20_000)).content).toBe(LITE.model);
      advance(31_000);
    }
    up = true;
    expect((await write(client, 20_000)).content).toBe(HELIUM.model);
  });

  it('counts a request that timed out against the day', async () => {
    const hang: Run = async () => {
      throw new Error('Request timed out.');
    };
    const { client, lines } = setup({ [KEYS.a]: hang }, config({}, 2));
    await client.complete({ kind: 'chat', role: 'lookup', messages: msgs, attemptMs: 2_000 });
    expect(lines.map((l) => (JSON.parse(l) as { slot: string }).slot)).toEqual([
      'gemini#1',
      'gemini#2',
    ]);
  });

  it('moves a request that hangs on to the next key', async () => {
    const timeouts: Array<number | undefined> = [];
    const hang: Run = async (req) => {
      timeouts.push(req.timeoutMs);
      throw Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' });
    };
    const { client, calls } = setup({ [KEYS.a]: hang }, config({}, 3));
    await client.complete({ kind: 'chat', role: 'lookup', messages: msgs, attemptMs: 2_000 });
    expect(calls).toEqual([KEYS.a, KEYS.b]);
    expect(timeouts).toEqual([2_000]);
  });

  it.each([20_000, undefined])('asks the preferred model first (budget: %s)', async (budgetMs) => {
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      return ok('x');
    };
    const { client } = setup({ [KEYS.a]: run });
    await client.complete({
      kind: 'chat',
      role: 'write',
      messages: msgs,
      ...(budgetMs === undefined ? {} : { budgetMs }),
      prefer: LITE.model,
    });
    expect(models).toEqual([LITE.model]);
  });

  it.each([
    [{ only: [LITE.model] }, LITE.model],
    [{ skip: [HELIUM.model, LITE.model] }, QWEN.model],
  ])('keeps to the models the request allows: %o', async (allowed, expected) => {
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      return ok('x');
    };
    const { client } = setup({ [KEYS.a]: run, [KEYS.groq]: run });
    await client.complete({
      kind: 'chat',
      role: 'write',
      messages: msgs,
      budgetMs: 20_000,
      ...allowed,
    });
    expect(models).toEqual([expected]);
  });

  it('with one try, does not ask a second model after one that fails or is overloaded', async () => {
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      throw new Error('Request timed out.');
    };
    const { client } = setup({ [KEYS.a]: run, [KEYS.b]: run, [KEYS.c]: run });
    const once = () =>
      client.complete({
        kind: 'chat',
        role: 'write',
        messages: msgs,
        budgetMs: 20_000,
        oneTry: true,
      });
    await expect(once()).rejects.toThrow(/timed out/);
    // It is passed over for a while, and the next model still is not asked.
    await expect(once()).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(models).toEqual([HELIUM.model]);
  });

  it('with one try, goes to the next model when the first has used up its day', async () => {
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      return ok('x');
    };
    const spent = { ...limits(), [modelKey(HELIUM)]: lane(null, 1) };
    const { client } = setup({ [KEYS.a]: run }, config({ limits: spent }, 1));
    for (let i = 0; i < 2; i += 1)
      await client.complete({
        kind: 'chat',
        role: 'write',
        messages: msgs,
        budgetMs: 20_000,
        oneTry: true,
      });
    expect(models).toEqual([HELIUM.model, LITE.model]);
  });

  it('says so when the request allows no listed model', async () => {
    const { client, calls } = setup();
    await expect(
      client.complete({ kind: 'chat', role: 'write', messages: msgs, only: ['gemini-none'] }),
    ).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(calls).toEqual([]);
  });

  it('asks a second key when the first is refused, then passes over the model for a while', async () => {
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      if (req.model === HELIUM.model && models.length < 5) throw overloaded();
      return ok('x');
    };
    const { client, advance } = setup({ [KEYS.a]: run, [KEYS.b]: run, [KEYS.c]: run });
    await write(client, 20_000);
    expect(models).toEqual([HELIUM.model, HELIUM.model, LITE.model]);
    await write(client, 20_000);
    expect(models).toEqual([HELIUM.model, HELIUM.model, LITE.model, LITE.model]);
    advance(31_000);
    await write(client, 20_000);
    expect(models.at(-1)).toBe(HELIUM.model);
  });

  it('stops when the time is gone, so the caller can use its faster way', async () => {
    let advance = (_ms: number) => {};
    const s = setup({
      [KEYS.a]: async () => {
        advance(20_000);
        throw new Error('Request timed out.');
      },
    });
    advance = s.advance;
    await expect(write(s.client, 20_000)).rejects.toThrow(/timed out/);
    expect(s.calls).toEqual([KEYS.a]);
  });

  it('does not make a request without a budget skip the model', async () => {
    let fail = true;
    const models: string[] = [];
    const run: Run = async (req) => {
      models.push(req.model);
      if (fail) throw overloaded();
      return ok('x');
    };
    const { client } = setup({ [KEYS.a]: run, [KEYS.b]: run, [KEYS.c]: run, [KEYS.groq]: run });
    await expect(write(client, 20_000)).rejects.toThrow();
    fail = false;
    models.length = 0;
    await write(client);
    expect(models).toEqual([HELIUM.model]);
  });
});
