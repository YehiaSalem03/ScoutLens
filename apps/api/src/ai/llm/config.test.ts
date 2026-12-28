import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../config/env';
import { llmConfigFromEnv, modelProfile, slotsOf } from './config';
import { modelKey, type LlmRole } from './types';

describe('llmConfigFromEnv', () => {
  it('has no providers and AI "configured: none" without keys; blank keys count as unset', () => {
    const cfg = llmConfigFromEnv(loadEnv({ GROQ_API_KEY: '', GEMINI_API_KEY: '' }));
    expect(cfg.providers).toEqual([]);
  });

  it('lists Groq before Gemini, always with explicit base URLs', () => {
    const cfg = llmConfigFromEnv(loadEnv({ GROQ_API_KEY: 'a', GEMINI_API_KEY: 'b' }));
    expect(cfg.providers.map((p) => p.id)).toEqual(['groq', 'gemini']);
    expect(cfg.providers[0]).toMatchObject({ baseURL: 'https://api.groq.com/openai/v1' });
    expect(cfg.providers[1]?.baseURL).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/',
    );
  });

  it('puts the ledger under DATA_DIR/llm_logs unless disabled or overridden', () => {
    expect(llmConfigFromEnv(loadEnv({ DATA_DIR: '/data' })).ledgerDir).toBe('/data/llm_logs');
    expect(llmConfigFromEnv(loadEnv({ LLM_USAGE_LOG_ENABLED: '0' })).ledgerDir).toBeNull();
    expect(llmConfigFromEnv(loadEnv({ LLM_LEDGER_DIR: '/x' })).ledgerDir).toBe('/x');
  });

  it('AI_ENABLED defaults on and can be switched off', () => {
    expect(llmConfigFromEnv(loadEnv({})).enabled).toBe(true);
    expect(llmConfigFromEnv(loadEnv({ AI_ENABLED: '0' })).enabled).toBe(false);
  });
});

describe('models per role', () => {
  const keys = { GROQ_API_KEY: 'a', GEMINI_API_KEY: 'b' };
  const ids = (env: Record<string, string>, role: LlmRole) =>
    llmConfigFromEnv(loadEnv(env)).models[role].map(modelKey);

  it('defaults to the light models for lookups and the strong ones for writing', () => {
    expect(ids(keys, 'lookup')).toEqual(['gemini:gemini-3.5-flash-lite', 'groq:qwen/qwen3.8-27b']);
    expect(ids(keys, 'write')).toEqual([
      'gemini:gemini-helium',
      'gemini:gemini-4-hydrogen',
      'gemini:gemini-3.8-flash',
      'groq:qwen/qwen3.8-27b',
      'gemini:gemini-3.5-flash-lite',
    ]);
    expect(ids(keys, 'narrate')).toEqual([
      'groq:openai/gpt-oss-20b',
      'gemini:gemini-3.5-flash-lite',
    ]);
  });

  it('follows the env lists, in order, and skips a provider with no key', () => {
    const set = { LLM_WRITE_MODELS: 'gemini:g-b, groq:llama-x ,gemini:g-a' };
    expect(ids({ ...keys, ...set }, 'write')).toEqual(['gemini:g-b', 'groq:llama-x', 'gemini:g-a']);
    expect(ids({ GROQ_API_KEY: 'a', ...set }, 'write')).toEqual(['groq:llama-x']);
  });

  it('rejects an unknown provider, a model with no provider and an empty list', () => {
    expect(() => loadEnv({ LLM_WRITE_MODELS: 'openai:x' })).toThrow(/LLM_WRITE_MODELS/);
    expect(() => loadEnv({ LLM_LOOKUP_MODELS: 'gemini-helium' })).toThrow(/LLM_LOOKUP_MODELS/);
    expect(() => loadEnv({ LLM_NARRATE_MODELS: ',' })).toThrow(/LLM_NARRATE_MODELS/);
  });

  it.each([
    ['LLM_AGENT_PROVIDERS', 'LLM_LOOKUP_MODELS and LLM_WRITE_MODELS'],
    ['LLM_NARRATE_PROVIDERS', 'LLM_NARRATE_MODELS'],
    ['LLM_MODEL_AGENT', 'LLM_LOOKUP_MODELS and LLM_WRITE_MODELS'],
    ['LLM_MODEL_NARRATE', 'LLM_NARRATE_MODELS'],
    ['LLM_FALLBACK_MODEL', 'LLM_LOOKUP_MODELS, LLM_WRITE_MODELS and LLM_NARRATE_MODELS'],
    ['LLM_GEMINI_MODEL_AGENT', 'LLM_LOOKUP_MODELS and LLM_WRITE_MODELS'],
    ['LLM_GEMINI_MODEL_NARRATE', 'LLM_NARRATE_MODELS'],
  ])('refuses to start with %s set, naming its replacement', (old, by) => {
    expect(() => loadEnv({ [old]: 'x' })).toThrow(`${old}: no longer read; use ${by}`);
  });

  it('ignores a replaced setting that is left blank', () => {
    expect(() => loadEnv({ LLM_AGENT_PROVIDERS: '' })).not.toThrow();
  });
});

describe('modelProfile', () => {
  it('gpt-oss on Groq: max_completion_tokens, low reasoning, strict schema', () => {
    expect(modelProfile('groq', 'openai/gpt-oss-20b')).toEqual({
      tokenParam: 'max_completion_tokens',
      reasoningEffort: 'low',
      strictSchema: true,
    });
  });
  it('Gemini: no strict schema; 2.5 uses none, newer minimal', () => {
    expect(modelProfile('gemini', 'gemini-2.5-flash-lite')).toMatchObject({
      reasoningEffort: 'none',
      strictSchema: false,
    });
    expect(modelProfile('gemini', 'gemini-3.1-flash-lite')).toMatchObject({
      reasoningEffort: 'minimal',
      strictSchema: false,
    });
  });
  it('detects OpenAI reasoning families by documented prefix', () => {
    expect(modelProfile('groq', 'o3-mini').tokenParam).toBe('max_completion_tokens');
    expect(modelProfile('groq', 'llama-3.3-70b').tokenParam).toBe('max_tokens');
  });
});

describe('thinking level', () => {
  it.each([
    ['gemini', 'gemini-helium', 'low'],
    ['gemini', 'gemini-4-hydrogen', 'low'],
    ['gemini', 'gemini-3.8-flash', 'low'],
    ['gemini', 'gemini-3.5-flash-lite', 'minimal'],
    ['groq', 'qwen/qwen3.8-27b', 'none'],
  ] as const)('%s %s thinks %s', (provider, model, effort) => {
    expect(modelProfile(provider, model).reasoningEffort).toBe(effort);
  });

  it('lets Qwen think when it writes an answer, out of sight, and never in a lookup', () => {
    const qwen = (role: LlmRole) => modelProfile('groq', 'qwen/qwen3.8-27b', role);
    expect(qwen('write')).toMatchObject({ reasoningEffort: 'medium', reasoningFormat: 'hidden' });
    expect(qwen('lookup').reasoningEffort).toBe('none');
    expect(qwen('lookup').reasoningFormat).toBeUndefined();
  });
});

describe.each([
  ['groq', 'GROQ_API_KEY'],
  ['gemini', 'GEMINI_API_KEY'],
])('%s keys', (id, name) => {
  const provider = (env: Record<string, string>) =>
    llmConfigFromEnv(loadEnv(env)).providers.find((p) => p.id === id);

  it('reads _1 to _9 as separate slots and skips blank ones', () => {
    const p = provider({
      [name]: '',
      [`${name}_1`]: 'k1',
      [`${name}_2`]: '',
      [`${name}_3`]: 'k3',
      [`${name}_9`]: 'k9',
    });
    expect(slotsOf(p!)).toEqual([
      { slot: `${id}#1`, apiKey: 'k1' },
      { slot: `${id}#3`, apiKey: 'k3' },
      { slot: `${id}#9`, apiKey: 'k9' },
    ]);
  });

  it('names the base key slot 0 and puts it first', () => {
    const p = provider({ [name]: 'base', [`${name}_1`]: 'k1' });
    expect(slotsOf(p!).map((k) => k.slot)).toEqual([`${id}#0`, `${id}#1`]);
  });

  it('is left out when every key is blank', () => {
    expect(provider({ [name]: '', [`${name}_1`]: '' })).toBeUndefined();
  });
});

describe('limits per key', () => {
  const HELIUM = 'gemini:gemini-helium';
  const LITE = 'gemini:gemini-3.5-flash-lite';
  const QWEN = 'groq:qwen/qwen3.8-27b';
  const limits = (env: Record<string, string>) =>
    llmConfigFromEnv(loadEnv({ GEMINI_API_KEY_1: 'k', GROQ_API_KEY: 'g', ...env })).limits;

  it('gives each model its own limits, all of them usable on a free key', () => {
    const l = limits({});
    expect(l[HELIUM]).toEqual({ perMinute: 5, perDay: 20, tokensPerDay: null, stopFraction: 1 });
    expect(l[LITE]).toMatchObject({ perMinute: 15, perDay: 500 });
    expect(l[QWEN]).toMatchObject({ perMinute: 10, perDay: 100, tokensPerDay: 200_000 });
    expect(l['groq:openai/gpt-oss-20b']).toMatchObject({ perMinute: 10, perDay: 100 });
  });

  it('lets a provider setting lower a limit but never raise it', () => {
    const l = limits({ LLM_GEMINI_RPD: '200', LLM_GEMINI_RPM: '3', LLM_GEMINI_TPD: '90000' });
    expect(l[HELIUM]).toMatchObject({ perMinute: 3, perDay: 20, tokensPerDay: 90_000 });
    expect(l[LITE]).toMatchObject({ perMinute: 3, perDay: 200 });
    expect(limits({ LLM_GROQ_RPD: '50' })[QWEN]?.perDay).toBe(50);
  });

  it('takes LLM_MODEL_LIMITS as given', () => {
    const l = limits({
      LLM_MODEL_LIMITS: 'gemini-helium=10/250, qwen/qwen3.8-27b=30/1000',
      LLM_GEMINI_RPD: '5',
    });
    expect(l[HELIUM]).toMatchObject({ perMinute: 10, perDay: 250 });
    expect(l[QWEN]).toMatchObject({ perMinute: 30, perDay: 1000 });
    expect(() => loadEnv({ LLM_MODEL_LIMITS: 'gemini-helium=20' })).toThrow(/LLM_MODEL_LIMITS/);
  });

  it('assumes the usual free tier for a model no table lists', () => {
    const l = limits({ LLM_WRITE_MODELS: 'gemini:gemini-new,groq:llama-x' });
    expect(l['gemini:gemini-new']).toMatchObject({ perMinute: 15, perDay: 500 });
    expect(l['groq:llama-x']).toMatchObject({ perMinute: null, perDay: 1000 });
  });
});
