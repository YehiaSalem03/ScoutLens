import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../config/env';
import { chainFor, llmConfigFromEnv, modelProfile, slotsOf } from './config';

describe('llmConfigFromEnv', () => {
  it('has no providers and AI "configured: none" without keys; blank keys count as unset', () => {
    const cfg = llmConfigFromEnv(loadEnv({ GROQ_API_KEY: '', GEMINI_API_KEY: '' }));
    expect(cfg.providers).toEqual([]);
  });

  it('orders Groq before Gemini, always with explicit base URLs, and maps models per role', () => {
    const cfg = llmConfigFromEnv(loadEnv({ GROQ_API_KEY: 'a', GEMINI_API_KEY: 'b' }));
    expect(cfg.providers.map((p) => p.id)).toEqual(['groq', 'gemini']);
    expect(cfg.providers[0]).toMatchObject({
      baseURL: 'https://api.groq.com/openai/v1',
      models: { narrate: 'openai/gpt-oss-20b', agent: 'openai/gpt-oss-120b' },
    });
    expect(cfg.providers[1]?.baseURL).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/',
    );
  });

  it('takes limits from tunables unless overridden, and stops at 80%', () => {
    const base = llmConfigFromEnv(loadEnv({}));
    expect(base.limits.groq).toEqual({ requestsPerDay: 1000, tokensPerDay: 200_000 });
    expect(base.stopFraction).toBe(0.8);
    expect(llmConfigFromEnv(loadEnv({ LLM_GROQ_RPD: '50' })).limits.groq.requestsPerDay).toBe(50);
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

describe('provider order per role', () => {
  const keys = { GROQ_API_KEY: 'a', GEMINI_API_KEY: 'b' };
  const ids = (cfg: ReturnType<typeof llmConfigFromEnv>, role: 'agent' | 'narrate') =>
    chainFor(cfg, role).map((p) => p.id);

  it('defaults to Gemini first for the agent and Groq first for narration', () => {
    const cfg = llmConfigFromEnv(loadEnv(keys));
    expect(ids(cfg, 'agent')).toEqual(['gemini', 'groq']);
    expect(ids(cfg, 'narrate')).toEqual(['groq', 'gemini']);
  });

  it('follows the env lists and skips a provider with no key', () => {
    const cfg = llmConfigFromEnv(
      loadEnv({ GROQ_API_KEY: 'a', LLM_AGENT_PROVIDERS: 'gemini, groq' }),
    );
    expect(ids(cfg, 'agent')).toEqual(['groq']);
    const swapped = llmConfigFromEnv(loadEnv({ ...keys, LLM_NARRATE_PROVIDERS: 'gemini,groq' }));
    expect(ids(swapped, 'narrate')).toEqual(['gemini', 'groq']);
  });

  it('takes per-role Gemini models, defaulting to the fallback model', () => {
    const base = llmConfigFromEnv(loadEnv(keys)).providers[1]?.models;
    expect(base).toEqual({ narrate: 'gemini-3.5-flash-lite', agent: 'gemini-3.5-flash-lite' });
    const set = llmConfigFromEnv(
      loadEnv({ ...keys, LLM_GEMINI_MODEL_AGENT: 'g-a', LLM_GEMINI_MODEL_NARRATE: 'g-n' }),
    ).providers[1]?.models;
    expect(set).toEqual({ narrate: 'g-n', agent: 'g-a' });
  });

  it('rejects an unknown provider id and an empty list', () => {
    expect(() => loadEnv({ LLM_AGENT_PROVIDERS: 'gemini,openai' })).toThrow(/LLM_AGENT_PROVIDERS/);
    expect(() => loadEnv({ LLM_NARRATE_PROVIDERS: ',' })).toThrow(/LLM_NARRATE_PROVIDERS/);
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

describe('Gemini keys and limits', () => {
  const gemini = (env: Record<string, string>) =>
    llmConfigFromEnv(loadEnv(env)).providers.find((p) => p.id === 'gemini');

  it('reads GEMINI_API_KEY_1..9 as separate slots and skips blank ones', () => {
    const p = gemini({
      GEMINI_API_KEY: '',
      GEMINI_API_KEY_1: 'k1',
      GEMINI_API_KEY_2: '',
      GEMINI_API_KEY_3: 'k3',
      GEMINI_API_KEY_9: 'k9',
    });
    expect(slotsOf(p!)).toEqual([
      { slot: 'gemini#1', apiKey: 'k1' },
      { slot: 'gemini#3', apiKey: 'k3' },
      { slot: 'gemini#9', apiKey: 'k9' },
    ]);
  });

  it('names the base key slot gemini#0 and puts it first', () => {
    const p = gemini({ GEMINI_API_KEY: 'base', GEMINI_API_KEY_1: 'k1' });
    expect(slotsOf(p!).map((k) => k.slot)).toEqual(['gemini#0', 'gemini#1']);
  });

  it('leaves Gemini out when every key is blank', () => {
    expect(gemini({ GEMINI_API_KEY: '', GEMINI_API_KEY_1: '' })).toBeUndefined();
  });

  it('gates Gemini on 500 requests a day and 15 a minute per key, with no token cap by default', () => {
    const cfg = llmConfigFromEnv(loadEnv({ GEMINI_API_KEY_1: 'k' }));
    expect(cfg.limits.gemini).toEqual({ requestsPerDay: 500, tokensPerDay: null });
    expect(cfg.rpm).toEqual({ gemini: 15 });
  });

  it('takes Gemini limits from env, and a token cap only when set', () => {
    const cfg = llmConfigFromEnv(
      loadEnv({ LLM_GEMINI_RPD: '200', LLM_GEMINI_RPM: '5', LLM_GEMINI_TPD: '90000' }),
    );
    expect(cfg.limits.gemini).toEqual({ requestsPerDay: 200, tokensPerDay: 90_000 });
    expect(cfg.rpm?.gemini).toBe(5);
  });

  it('leaves Groq limits unchanged and Groq unpaced', () => {
    const cfg = llmConfigFromEnv(loadEnv({}));
    expect(cfg.limits.groq).toEqual({ requestsPerDay: 1000, tokensPerDay: 200_000 });
    expect(cfg.rpm?.groq).toBeUndefined();
  });
});
