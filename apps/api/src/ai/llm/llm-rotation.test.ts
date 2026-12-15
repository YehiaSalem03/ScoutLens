import { describe, expect, it, vi } from 'vitest';
import type { LlmConfig } from './config';
import { LlmClient, type TransportFactory } from './llm-client';
import type { LlmTransport, TransportResponse } from './types';
import { LlmUnavailableError } from './types';
import { UsageLedger } from './usage-ledger';

// Fake keys: the tests prove these strings never reach a log, a ledger line or an error.
const KEYS = { a: 'fake-key-AAAA', b: 'fake-key-BBBB', c: 'fake-key-CCCC', groq: 'fake-key-GROQ' };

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

function config(over: Partial<LlmConfig> = {}): LlmConfig {
  return {
    enabled: true,
    providers: [
      {
        id: 'groq',
        apiKey: KEYS.groq,
        baseURL: 'https://groq.test/v1',
        models: { narrate: 'openai/gpt-oss-20b', agent: 'openai/gpt-oss-120b' },
      },
      {
        id: 'gemini',
        apiKey: KEYS.a,
        keys: [
          { slot: 'gemini#1', apiKey: KEYS.a },
          { slot: 'gemini#2', apiKey: KEYS.b },
          { slot: 'gemini#3', apiKey: KEYS.c },
        ],
        baseURL: 'https://gem.test/',
        models: { narrate: 'gemini-3.5-flash-lite', agent: 'gemini-3.5-flash-lite' },
      },
    ],
    order: { agent: ['gemini', 'groq'], narrate: ['groq', 'gemini'] },
    timeoutMs: 5000,
    maxRetries: 2,
    ledgerDir: null,
    limits: {
      groq: { requestsPerDay: 100, tokensPerDay: 100_000 },
      gemini: { requestsPerDay: 100, tokensPerDay: null },
    },
    rpm: { gemini: 15 },
    stopFraction: 0.8,
    dailyBudgetUsd: 0,
    breaker: { failureThreshold: 3, openMs: 300_000 },
    ...over,
  };
}

/** Transports are told apart by the key they were built with; `calls` lists the keys used, in order. */
function setup(byKey: Record<string, LlmTransport['complete']>, cfg: LlmConfig = config()) {
  const lines: string[] = [];
  const warnings: string[] = [];
  const calls: string[] = [];
  const ledger = new UsageLedger({
    dir: null,
    limits: cfg.limits,
    slots: cfg.providers.flatMap((p) => p.keys?.map((k) => k.slot) ?? [p.id]),
    stopFraction: cfg.stopFraction,
    stdout: (l) => lines.push(l),
  });
  const factory: TransportFactory = (p) => ({
    complete: async (req) => {
      calls.push(p.apiKey);
      const run = byKey[p.apiKey];
      if (!run) throw new Error(`no mock for ${p.id}`);
      return run(req);
    },
  });
  let t = 1_000_000;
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
const ask = (client: LlmClient, role: 'agent' | 'narrate' = 'agent') =>
  client.complete({ kind: 'chat', role, messages: msgs });

describe('Gemini key rotation', () => {
  it('round-robins the keys, one further along per request', async () => {
    const same = async () => ok('x');
    const { client, calls } = setup({ [KEYS.a]: same, [KEYS.b]: same, [KEYS.c]: same });
    for (let i = 0; i < 4; i++) await ask(client);
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c, KEYS.a]);
  });

  it('tries the next key at once when one returns 429, before any other provider', async () => {
    const groq = vi.fn(async () => ok('groq'));
    const { client, calls } = setup({
      [KEYS.a]: async () => {
        throw rateLimited();
      },
      [KEYS.b]: async () => ok('from b'),
      [KEYS.groq]: groq,
    });
    const res = await ask(client);
    expect(res).toMatchObject({ provider: 'gemini', content: 'from b' });
    expect(calls).toEqual([KEYS.a, KEYS.b]);
    expect(groq).not.toHaveBeenCalled();
  });

  it('keeps a 429 key out for the retry-after, then lets it back in', async () => {
    let aFails = true;
    const { client, calls, advance } = setup({
      [KEYS.a]: async () => {
        if (aFails) throw rateLimited(30);
        return ok('a');
      },
      [KEYS.b]: async () => ok('b'),
      [KEYS.c]: async () => ok('c'),
    });
    await ask(client); // a 429s, b answers
    aFails = false;
    calls.length = 0;
    await ask(client); // cursor is on b
    await ask(client); // cursor on c
    await ask(client); // cursor on a again, but it is cooling
    expect(calls).not.toContain(KEYS.a);
    advance(31_000);
    calls.length = 0;
    for (let i = 0; i < 3; i++) await ask(client);
    expect(calls).toContain(KEYS.a);
  });

  it('skips a key whose daily request gate is reached and moves to the next key', async () => {
    const cfg = config({
      limits: {
        groq: { requestsPerDay: 100, tokensPerDay: 100_000 },
        gemini: { requestsPerDay: 5, tokensPerDay: null }, // stop at 4 per key
      },
    });
    const same = async () => ok('x');
    const { client, ledger, calls } = setup(
      { [KEYS.a]: same, [KEYS.b]: same, [KEYS.c]: same },
      cfg,
    );
    for (let i = 0; i < 4; i++) {
      ledger.record({
        kind: 'chat',
        provider: 'gemini',
        slot: 'gemini#1',
        model: 'm',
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
    for (let i = 0; i < 4; i++) await ask(client);
    expect(calls).not.toContain(KEYS.a);
    expect(new Set(calls)).toEqual(new Set([KEYS.b, KEYS.c]));
  });

  it('falls to Groq when every Gemini key is spent, as the role order says', async () => {
    const fail = async () => {
      throw rateLimited();
    };
    const { client, calls } = setup({
      [KEYS.a]: fail,
      [KEYS.b]: fail,
      [KEYS.c]: fail,
      [KEYS.groq]: async () => ok('from groq'),
    });
    const res = await ask(client);
    expect(res).toMatchObject({ provider: 'groq', content: 'from groq' });
    expect(calls).toEqual([KEYS.a, KEYS.b, KEYS.c, KEYS.groq]);
  });

  it('paces each key at the per-minute limit: once all are full the request goes to Groq', async () => {
    const cfg = config({ rpm: { gemini: 2 } });
    const same = async () => ok('x');
    const { client } = setup(
      { [KEYS.a]: same, [KEYS.b]: same, [KEYS.c]: same, [KEYS.groq]: async () => ok('groq') },
      cfg,
    );
    for (let i = 0; i < 6; i++) expect((await ask(client)).provider).toBe('gemini'); // 2 per key
    expect((await ask(client)).provider).toBe('groq');
  });

  it('with no other provider and every key inside its window, refuses honestly instead of hanging', async () => {
    const cfg = config({
      providers: [config().providers[1]!],
      order: { agent: ['gemini'], narrate: ['gemini'] },
      rpm: { gemini: 1 },
    });
    const same = async () => ok('x');
    const { client, calls } = setup({ [KEYS.a]: same, [KEYS.b]: same, [KEYS.c]: same }, cfg);
    for (let i = 0; i < 3; i++) await ask(client);
    calls.length = 0;
    // The window is 60s and the most a request waits is 40s.
    const err = await ask(client).catch((e: unknown) => e);
    expect((err as LlmUnavailableError).code).toBe('rate_limited');
    expect(calls).toEqual([]);
  });

  it('refuses with rate_limited when the only keys are cooling for longer than it will wait', async () => {
    const cfg = config({
      providers: [config().providers[1]!],
      order: { agent: ['gemini'], narrate: ['gemini'] },
    });
    const fail = async () => {
      throw rateLimited(120);
    };
    const { client } = setup({ [KEYS.a]: fail, [KEYS.b]: fail, [KEYS.c]: fail }, cfg);
    await ask(client).catch(() => {}); // all three 429 and cool down
    const err = await ask(client).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect((err as LlmUnavailableError).code).toBe('rate_limited');
  });

  it('keeps counts and breakers per key, and reports the provider as open only when all are', async () => {
    const boom = async () => {
      throw Object.assign(new Error('server error'), { status: 500 });
    };
    const { client } = setup(
      { [KEYS.a]: boom, [KEYS.b]: async () => ok('b'), [KEYS.c]: async () => ok('c') },
      config({ maxRetries: 0, breaker: { failureThreshold: 1, openMs: 300_000 } }),
    );
    await ask(client); // a fails (opens), b answers
    expect(client.breakerState('gemini#1')).toBe('open');
    expect(client.breakerState('gemini#2')).toBe('closed');
    expect(client.breakerState('gemini')).toBe('closed');
  });

  it('never lets a key reach a log line, the ledger or an error', async () => {
    const { client, lines, warnings, ledger } = setup({
      [KEYS.a]: async () => {
        throw rateLimited();
      },
      [KEYS.b]: async () => ok('b'),
    });
    await ask(client);
    const err = await ask(client).catch((e: unknown) => e);
    const everything = JSON.stringify([lines, warnings, ledger.snapshot(), String(err)]);
    for (const key of Object.values(KEYS)) expect(everything).not.toContain(key);
    expect(lines.some((l) => l.includes('"slot":"gemini#2"'))).toBe(true);
  });
});
