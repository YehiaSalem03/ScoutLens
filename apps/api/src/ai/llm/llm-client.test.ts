import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { LlmConfig } from './config';
import {
  CIRCUIT_REASON,
  FOREIGN_THOUGHT_SIGNATURE,
  LlmClient,
  adaptRequest,
  toOpenAiMessage,
  type TransportFactory,
} from './llm-client';
import {
  LlmOutputError,
  LlmProviderError,
  LlmUnavailableError,
  modelKey,
  type LaneLimit,
  type LlmTransport,
  type TransportRequest,
  type TransportResponse,
} from './types';
import { UsageLedger } from './usage-ledger';

const ok = (content: string, over: Partial<TransportResponse> = {}): TransportResponse => ({
  content,
  toolCalls: [],
  usage: { inputTokens: 100, outputTokens: 20, cachedInputTokens: 0 },
  finishReason: 'stop',
  model: 'm',
  ...over,
});
const httpErr = (status: number, message = 'boom') => Object.assign(new Error(message), { status });

const free = (over: Partial<LaneLimit> = {}): LaneLimit => ({
  perMinute: null,
  perDay: 100,
  tokensPerDay: 100_000,
  stopFraction: 1,
  ...over,
});

const GROQ_20 = { provider: 'groq' as const, model: 'openai/gpt-oss-20b' };
const GROQ_120 = { provider: 'groq' as const, model: 'openai/gpt-oss-120b' };
const GEM = { provider: 'gemini' as const, model: 'gemini-3.1-flash-lite' };

const limitsFor = (groq: LaneLimit, gemini: LaneLimit): LlmConfig['limits'] => ({
  [modelKey(GROQ_20)]: groq,
  [modelKey(GROQ_120)]: groq,
  [modelKey(GEM)]: gemini,
});

function config(over: Partial<LlmConfig> = {}): LlmConfig {
  return {
    enabled: true,
    providers: [
      { id: 'groq', apiKey: 'k1', baseURL: 'https://groq.test/v1' },
      { id: 'gemini', apiKey: 'k2', baseURL: 'https://gem.test/' },
    ],
    models: {
      lookup: [GROQ_120, GEM],
      write: [GROQ_120, GEM],
      narrate: [GROQ_20, GEM],
    },
    timeoutMs: 5000,
    maxRetries: 2,
    ledgerDir: null,
    limits: limitsFor(free(), free()),
    dailyBudgetUsd: 0,
    breaker: { failureThreshold: 3, openMs: 300_000 },
    ...over,
  };
}

/** The default config with the lookup role asking a single, different Groq model. */
function lookupOn(model: string): LlmConfig {
  const base = config();
  return { ...base, models: { ...base.models, lookup: [{ provider: 'groq', model }] } };
}

function setup(
  transports: Partial<Record<'groq' | 'gemini', LlmTransport['complete']>>,
  cfg: LlmConfig = config(),
) {
  const lines: string[] = [];
  const ledger = new UsageLedger({
    dir: null,
    limits: cfg.limits,
    stdout: (l) => lines.push(l),
  });
  const factory: TransportFactory = (p) => ({
    complete:
      transports[p.id] ??
      (async () => {
        throw new Error(`no mock for ${p.id}`);
      }),
  });
  let t = 0;
  const client = new LlmClient({
    config: cfg,
    ledger,
    transportFactory: factory,
    sleep: async (ms) => {
      t += ms;
    },
    now: () => t,
  });
  return {
    client,
    ledger,
    lines,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

const msgs = [{ role: 'user' as const, content: 'hi' }];

describe('LlmClient.complete', () => {
  it('uses Groq first with the role model, gpt-oss parameter shape, and meters the call', async () => {
    const seen: TransportRequest[] = [];
    const { client, lines } = setup({
      groq: async (r) => {
        seen.push(r);
        return ok('hello');
      },
    });
    const res = await client.complete({
      kind: 'narration',
      role: 'narrate',
      messages: msgs,
      maxOutputTokens: 300,
    });
    expect(res).toMatchObject({ provider: 'groq', content: 'hello', attempts: 1 });
    expect(seen[0]).toMatchObject({
      model: 'openai/gpt-oss-20b',
      tokenParam: 'max_completion_tokens',
      maxOutputTokens: 300,
      reasoningEffort: 'low',
    });
    expect(JSON.parse(lines[0] as string)).toMatchObject({
      kind: 'narration',
      provider: 'groq',
      input_tokens: 100,
      output_tokens: 20,
      priced: true,
      cost_usd: 0,
    });
  });

  it('the lookup role uses its own model list', async () => {
    const seen: string[] = [];
    const { client } = setup({
      groq: async (r) => {
        seen.push(r.model);
        return ok('x');
      },
    });
    await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(seen).toEqual(['openai/gpt-oss-120b']);
  });

  it('tries models in the order listed for the role', async () => {
    const calls: string[] = [];
    const { client } = setup(
      {
        groq: async () => {
          calls.push('groq');
          return ok('g');
        },
        gemini: async () => {
          calls.push('gemini');
          return ok('m');
        },
      },
      config({ models: { lookup: [GEM, GROQ_120], write: [], narrate: [GROQ_20, GEM] } }),
    );
    expect((await client.complete({ kind: 'chat', role: 'lookup', messages: msgs })).provider).toBe(
      'gemini',
    );
    expect(
      (await client.complete({ kind: 'narration', role: 'narrate', messages: msgs })).provider,
    ).toBe('groq');
    expect(calls).toEqual(['gemini', 'groq']);
  });

  it('refuses a role whose list names no provider with a key, without calling any', async () => {
    const groq = vi.fn().mockResolvedValue(ok('g'));
    const { client } = setup(
      { groq },
      config({ models: { lookup: [], write: [], narrate: [GROQ_20] } }),
    );
    const err = await client
      .complete({ kind: 'chat', role: 'lookup', messages: msgs })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect((err as LlmUnavailableError).code).toBe('not_configured');
    expect(groq).not.toHaveBeenCalled();
  });

  it('retries a 429 on the same provider before falling back', async () => {
    const groq = vi
      .fn()
      .mockRejectedValueOnce(httpErr(429))
      .mockResolvedValueOnce(ok('second try'));
    const { client } = setup({ groq });
    const res = await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(res).toMatchObject({ provider: 'groq', attempts: 2 });
  });

  it('does not open the circuit on rate limits, so AI comes back once the limit lifts', async () => {
    const groq = vi.fn().mockRejectedValue(
      Object.assign(httpErr(429, 'Rate limit reached'), {
        headers: new Headers({ 'retry-after': '1' }),
      }),
    );
    const { client } = setup({ groq });
    for (let i = 0; i < 4; i++)
      await client.complete({ kind: 'chat', role: 'lookup', messages: msgs }).catch(() => {});
    expect(client.breakerState('groq')).toBe('closed');
    groq.mockResolvedValue(ok('back'));
    expect((await client.complete({ kind: 'chat', role: 'lookup', messages: msgs })).content).toBe(
      'back',
    );
  });

  it('hands a rate-limited call to Gemini at once instead of waiting', async () => {
    const groq = vi.fn().mockRejectedValue(
      Object.assign(httpErr(429, 'Rate limit reached'), {
        headers: new Headers({ 'retry-after': '20' }),
      }),
    );
    const gemini = vi.fn().mockResolvedValue(ok('from gemini'));
    const { client } = setup({ groq, gemini });
    const res = await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(res.provider).toBe('gemini');
    expect(groq).toHaveBeenCalledTimes(1);
  });

  it('falls through to Gemini when Groq fails with a non-retryable error, without retrying it', async () => {
    const groq = vi.fn().mockRejectedValue(httpErr(401, 'Invalid API Key'));
    const gemini = vi.fn().mockResolvedValue(ok('from gemini'));
    const { client } = setup({ groq, gemini });
    const res = await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(res.provider).toBe('gemini');
    expect(groq).toHaveBeenCalledTimes(1);
  });

  it('throws LlmProviderError naming every provider when all fail', async () => {
    const { client } = setup({
      groq: async () => {
        throw httpErr(401, 'bad');
      },
      gemini: async () => {
        throw httpErr(403, 'nope');
      },
    });
    const err = await client
      .complete({ kind: 'chat', role: 'lookup', messages: msgs })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmProviderError);
    expect((err as LlmProviderError).causes.map((c) => c.provider)).toEqual(['groq', 'gemini']);
  });

  it('opens the circuit after 3 consecutive failed calls, skips that provider, then reports the pause', async () => {
    const groq = vi.fn().mockRejectedValue(httpErr(401));
    const gemini = vi.fn().mockRejectedValue(httpErr(401));
    const { client, advance } = setup(
      { groq, gemini },
      config({ models: { lookup: [GROQ_120, GEM], write: [], narrate: [] } }),
    );
    for (let i = 0; i < 3; i++)
      await client.complete({ kind: 'chat', role: 'lookup', messages: msgs }).catch(() => {});
    expect(client.breakerState('groq')).toBe('open');
    groq.mockClear();
    const err = await client
      .complete({ kind: 'chat', role: 'lookup', messages: msgs })
      .catch((e: unknown) => e);
    expect(groq).not.toHaveBeenCalled();
    expect(err).toBeInstanceOf(LlmUnavailableError);
    expect((err as LlmUnavailableError).code).toBe('circuit_open');
    expect((err as LlmUnavailableError).reason).toBe(CIRCUIT_REASON);
    expect(client.availability()).toMatchObject({
      available: false,
      code: 'circuit_open',
      reason: CIRCUIT_REASON,
    });
    advance(300_000);
    groq.mockResolvedValue(ok('back'));
    expect((await client.complete({ kind: 'chat', role: 'lookup', messages: msgs })).content).toBe(
      'back',
    );
    expect(client.breakerState('groq')).toBe('closed');
  });

  it('skips a lane over its request budget and uses the next', async () => {
    const cfg = config({ limits: limitsFor(free({ perDay: 0 }), free()) });
    const groq = vi.fn().mockResolvedValue(ok('g'));
    const gemini = vi.fn().mockResolvedValue(ok('gem'));
    const { client } = setup({ groq, gemini }, cfg);
    expect((await client.complete({ kind: 'chat', role: 'lookup', messages: msgs })).provider).toBe(
      'gemini',
    );
    expect(groq).not.toHaveBeenCalled();
  });

  it('refuses with a budget error when every lane is over budget, without calling any', async () => {
    const zero = free({ perDay: 0 });
    const t = vi.fn();
    const { client } = setup({ groq: t, gemini: t }, config({ limits: limitsFor(zero, zero) }));
    const err = await client
      .complete({ kind: 'chat', role: 'lookup', messages: msgs })
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'budget' });
    expect(t).not.toHaveBeenCalled();
    expect(client.availability().code).toBe('budget');
  });

  it('a budget refusal does not count as a provider failure', async () => {
    const zero = free({ perDay: 0 });
    const { client } = setup({}, config({ limits: limitsFor(zero, zero) }));
    for (let i = 0; i < 5; i++)
      await client.complete({ kind: 'chat', role: 'lookup', messages: msgs }).catch(() => {});
    expect(client.breakerState('groq')).toBe('closed');
  });

  it('reports the slot and model that answered, and why the model stopped', async () => {
    const { client } = setup({ groq: async () => ok('cut', { finishReason: 'length' }) });
    const res = await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(res).toMatchObject({
      slot: 'groq',
      requestedModel: 'openai/gpt-oss-120b',
      finishReason: 'length',
    });
  });

  it('AI_ENABLED=false and no keys disable cleanly with a reason', async () => {
    const off = setup({}, config({ enabled: false }));
    expect(off.client.availability()).toMatchObject({ available: false, code: 'disabled' });
    await expect(
      off.client.complete({ kind: 'chat', role: 'lookup', messages: msgs }),
    ).rejects.toMatchObject({ code: 'disabled' });
    const none = setup({}, config({ providers: [] }));
    expect(none.client.availability()).toMatchObject({ available: false, code: 'not_configured' });
  });

  it('records an estimate when the provider reports no usage', async () => {
    const { client, lines } = setup({ groq: async () => ok('x'.repeat(40), { usage: null }) });
    await client.complete({
      kind: 'chat',
      role: 'lookup',
      messages: [{ role: 'user', content: 'y'.repeat(80) }],
    });
    expect(JSON.parse(lines[0] as string)).toMatchObject({ input_tokens: 20, output_tokens: 10 });
  });

  it('warns and records priced:false for a model missing from the price table', async () => {
    const cfg = lookupOn('mystery-model');
    const warn = vi.fn();
    const lines: string[] = [];
    const ledger = new UsageLedger({
      dir: null,
      limits: cfg.limits,
      stdout: (l) => lines.push(l),
    });
    const client = new LlmClient({
      config: cfg,
      ledger,
      logger: { warn },
      sleep: async () => {},
      transportFactory: () => ({ complete: async () => ok('x') }),
    });
    await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(JSON.parse(lines[0] as string).priced).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('mystery-model'));
  });

  it('swaps max_tokens for max_completion_tokens when the API says so, once', async () => {
    const cfg = lookupOn('unknown-model');
    const seen: string[] = [];
    const groq = async (r: TransportRequest) => {
      seen.push(r.tokenParam);
      if (r.tokenParam === 'max_tokens')
        throw httpErr(
          400,
          "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead.",
        );
      return ok('fine');
    };
    const { client } = setup({ groq }, cfg);
    await client.complete({ kind: 'chat', role: 'lookup', messages: msgs });
    expect(seen).toEqual(['max_tokens', 'max_completion_tokens']);
  });
});

describe('adaptRequest', () => {
  const base = (): TransportRequest => ({
    model: 'm',
    messages: [],
    maxOutputTokens: 1,
    tokenParam: 'max_completion_tokens',
    reasoningEffort: 'none',
    timeoutMs: 1,
  });
  it('drops a reasoning_effort the model rejects, once', () => {
    const r = base();
    const fixed = new Set<string>();
    expect(adaptRequest(httpErr(400, 'reasoning_effort is not supported'), r, fixed)).toBe(true);
    expect(r.reasoningEffort).toBeUndefined();
    expect(adaptRequest(httpErr(400, 'reasoning_effort is not supported'), r, fixed)).toBe(false);
  });
  it('ignores non-400 errors', () => {
    expect(adaptRequest(httpErr(500, 'reasoning_effort'), base(), new Set())).toBe(false);
  });
});

describe('LlmClient.completeJson', () => {
  const schema = z.object({ text: z.string(), ids: z.array(z.string()) });

  it('sends strict json_schema to Groq gpt-oss and parses a fenced answer', async () => {
    const seen: TransportRequest[] = [];
    const { client } = setup({
      groq: async (r) => {
        seen.push(r);
        return ok('```json\n{"text":"a","ids":["f1"]}\n```');
      },
    });
    const { data } = await client.completeJson({
      kind: 'narration',
      role: 'narrate',
      messages: msgs,
      name: 'narration',
      schema,
    });
    expect(data).toEqual({ text: 'a', ids: ['f1'] });
    const rf = seen[0]?.responseFormat;
    expect(rf?.type).toBe('json_schema');
    if (rf?.type === 'json_schema') {
      expect(rf.schema['additionalProperties']).toBe(false);
      expect(rf.schema).not.toHaveProperty('$schema');
    }
  });

  it('uses json_object on Gemini and still validates with zod', async () => {
    const seen: TransportRequest[] = [];
    const { client } = setup({
      groq: async () => {
        throw httpErr(401);
      },
      gemini: async (r) => {
        seen.push(r);
        return ok('{"text":"b","ids":[]}');
      },
    });
    const { data, result } = await client.completeJson({
      kind: 'narration',
      role: 'narrate',
      messages: msgs,
      name: 'n',
      schema,
    });
    expect(result.provider).toBe('gemini');
    expect(data.text).toBe('b');
    expect(seen[0]?.responseFormat).toEqual({ type: 'json_object' });
  });

  it('throws LlmOutputError with the raw text when JSON is invalid or fails the schema, and still meters the call', async () => {
    const { client, lines } = setup({ groq: async () => ok('{"text": 5}') });
    const err = await client
      .completeJson({ kind: 'narration', role: 'narrate', messages: msgs, name: 'n', schema })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmOutputError);
    expect((err as LlmOutputError).raw).toBe('{"text": 5}');
    expect(lines).toHaveLength(1);
    const bad = setup({ groq: async () => ok('sorry, no') });
    await expect(
      bad.client.completeJson({
        kind: 'narration',
        role: 'narrate',
        messages: msgs,
        name: 'n',
        schema,
      }),
    ).rejects.toBeInstanceOf(LlmOutputError);
  });

  it('does not send a response_format alongside tools', async () => {
    const seen: TransportRequest[] = [];
    const { client } = setup({
      groq: async (r) => {
        seen.push(r);
        return ok('{"text":"a","ids":[]}');
      },
    });
    await client.complete({
      kind: 'chat_tools',
      role: 'lookup',
      messages: msgs,
      tools: [{ name: 't', description: 'd', parameters: { type: 'object' } }],
      structured: { name: 'x', schema: {} },
    });
    expect(seen[0]?.responseFormat).toBeUndefined();
  });
});

describe('toOpenAiMessage', () => {
  const call = (signature?: string, model?: string) => ({
    role: 'assistant' as const,
    content: null,
    toolCalls: [
      {
        id: 'c1',
        name: 'search_players',
        arguments: '{}',
        ...(signature ? { signature } : {}),
        ...(model ? { model } : {}),
      },
    ],
  });
  const sent = (m: ReturnType<typeof call>, p: 'groq' | 'gemini', model = 'gemini-helium') =>
    (toOpenAiMessage(m, p, model)['tool_calls'] as Array<Record<string, unknown>>)[0] as Record<
      string,
      unknown
    >;
  const signed = (thought_signature: string) => ({ google: { thought_signature } });

  it('sends a thought signature back only to the model that made it', () => {
    const made = call('sig-1', 'gemini-helium');
    expect(sent(made, 'gemini')['extra_content']).toEqual(signed('sig-1'));
    expect(sent(made, 'gemini', 'gemini-3.5-flash-lite')['extra_content']).toEqual(
      signed(FOREIGN_THOUGHT_SIGNATURE),
    );
  });

  it('sends the placeholder for a call with no signature or no known model', () => {
    for (const m of [call(), call('sig-1')]) {
      expect(sent(m, 'gemini')['extra_content']).toEqual(signed(FOREIGN_THOUGHT_SIGNATURE));
    }
  });

  it('sends Groq no Gemini fields', () => {
    expect(sent(call('sig-1'), 'groq')).not.toHaveProperty('extra_content');
  });
});
