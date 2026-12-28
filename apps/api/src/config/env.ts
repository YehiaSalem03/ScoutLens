/**
 * Environment contract, validated once at boot.
 *
 * Design position: a misconfigured process must refuse to start with a message naming
 * every bad variable, not fail on the first request. The schema also holds the safe
 * defaults: DATA_SCOPE defaults to `pl1516` and never to a larger scope (the Premier
 * League season is the demo; bigger scopes are an explicit opt-in, docs/DATA_EXPANSION.md).
 * A renamed setting stops the boot and names its replacement, so it is never silently ignored.
 */
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { PAID_GEMINI_PRICES, resolvePrice } from '../ai/llm/pricing';
import type { ModelRef } from '../ai/llm/types';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const commaList = (v: string): string[] =>
  v
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');

/** A comma list of `provider:model`: order is the fallback order; an unknown provider fails boot. */
const modelList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform(commaList)
    .pipe(
      z
        .array(
          z.string().regex(/^(groq|gemini):\S+$/, 'each entry is groq:<model> or gemini:<model>'),
        )
        .min(1),
    )
    .transform((entries): ModelRef[] =>
      [...new Set(entries)].map((entry) => {
        const at = entry.indexOf(':');
        return {
          provider: entry.slice(0, at) as ModelRef['provider'],
          model: entry.slice(at + 1),
        };
      }),
    );

/** `model=perMinute/perDay`, comma separated. */
const modelLimits = z
  .string()
  .default('')
  .transform((v, ctx) => {
    const limits: Record<string, { perMinute: number; perDay: number }> = {};
    for (const entry of commaList(v)) {
      const m = /^([^=]+)=([1-9]\d*)\/([1-9]\d*)$/.exec(entry);
      if (!m) {
        ctx.addIssue({ code: 'custom', message: 'each entry is model=perMinute/perDay' });
        continue;
      }
      limits[(m[1] as string).trim()] = { perMinute: Number(m[2]), perDay: Number(m[3]) };
    }
    return limits;
  });

const LOOKUP_MODELS = 'gemini:gemini-3.5-flash-lite,groq:qwen/qwen3.8-27b';
const WRITE_MODELS = [
  'gemini:gemini-helium',
  'gemini:gemini-4-hydrogen',
  'gemini:gemini-3.8-flash',
  'groq:qwen/qwen3.8-27b',
  'gemini:gemini-3.5-flash-lite',
].join(',');
const NARRATE_MODELS = 'groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().min(1).default('0.0.0.0'),
  /** Directory holding build/ (resolved against the working directory). */
  DATA_DIR: z.string().min(1).default('../../data'),
  DATA_SCOPE: z.enum(['fixture', 'pl1516', 'big4_1516', 'full']).default('pl1516'),
  /** Which synthetic set the `fixture` scope uses (a = one competition, b = two). */
  FIXTURE_VARIANT: z.enum(['a', 'b']).default('a'),
  /** Explicit database file; overrides the DATA_DIR/DATA_SCOPE derivation. */
  DUCKDB_PATH: z.string().min(1).optional(),
  DUCKDB_MEMORY_LIMIT: z
    .string()
    .regex(/^\d+(\.\d+)?\s?(MB|GB|MiB|GiB)$/i)
    .default('1GB'),
  DUCKDB_THREADS: z.coerce.number().int().min(1).max(32).default(2),
  /** Comma-separated browser origins allowed by CORS. */
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  /** Set behind a proxy (Cloud Run, a Compose VM with a reverse proxy) so throttling sees the client IP. */
  TRUST_PROXY: bool.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Swagger UI at /docs and the OpenAPI JSON at /docs-json. */
  DOCS_ENABLED: bool.default(true),
  /** Requests per minute per IP for the `default` throttler (PLAN.md section 7: 120). */
  RATE_LIMIT_DEFAULT_PER_MIN: z.coerce.number().int().min(1).default(120),
  /** The same limit for the web server's own page renders (TRUST_PROXY on, no X-Forwarded-For). */
  RATE_LIMIT_SSR_PER_MIN: z.coerce.number().int().min(1).default(3000),
  /** Questions one address may ask the AI in 24 hours, counted over every AI question route. */
  AI_QUESTIONS_PER_DAY_PER_IP: z.coerce.number().int().min(1).default(30),
  /** Takedown switch (ADR 0007); off answers 451 on every route but /health. */
  PUBLIC_DEMO: bool.default(true),
  /** Switch for the match replay stream (event-level data); off answers 404 within a restart (PLAN.md section 11, licence risk). */
  REPLAY_ENABLED: bool.default(true),
  /** Concurrent replay streams per client IP (PLAN.md section 7: 4). */
  REPLAY_MAX_STREAMS_PER_IP: z.coerce
    .number()
    .int()
    .min(1)
    .default(TUNABLES.replay.maxStreamsPerIp.value),
  /** Master kill switch for the AI layer (PLAN section 10); 0 serves deterministic text only. */
  AI_ENABLED: bool.default(true),
  /** Give a saved answer after a short pause, at the pace of a live one; off gives it at once. */
  AI_SAVED_PAUSE: bool.default(true),
  /**
   * Groq and Gemini keys; blank ones are skipped and a provider with none is left out of the chain.
   * Each key is its own rotation slot (`groq#0` for the base key, `groq#N` for `_N`). Secrets: never
   * logged or returned.
   */
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY_1: z.string().min(1).optional(),
  GROQ_API_KEY_2: z.string().min(1).optional(),
  GROQ_API_KEY_3: z.string().min(1).optional(),
  GROQ_API_KEY_4: z.string().min(1).optional(),
  GROQ_API_KEY_5: z.string().min(1).optional(),
  GROQ_API_KEY_6: z.string().min(1).optional(),
  GROQ_API_KEY_7: z.string().min(1).optional(),
  GROQ_API_KEY_8: z.string().min(1).optional(),
  GROQ_API_KEY_9: z.string().min(1).optional(),
  GROQ_BASE_URL: z.url().default('https://api.groq.com/openai/v1'),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_API_KEY_1: z.string().min(1).optional(),
  GEMINI_API_KEY_2: z.string().min(1).optional(),
  GEMINI_API_KEY_3: z.string().min(1).optional(),
  GEMINI_API_KEY_4: z.string().min(1).optional(),
  GEMINI_API_KEY_5: z.string().min(1).optional(),
  GEMINI_API_KEY_6: z.string().min(1).optional(),
  GEMINI_API_KEY_7: z.string().min(1).optional(),
  GEMINI_API_KEY_8: z.string().min(1).optional(),
  GEMINI_API_KEY_9: z.string().min(1).optional(),
  GEMINI_BASE_URL: z.url().default('https://generativelanguage.googleapis.com/v1beta/openai/'),
  /**
   * Models per job, as `provider:model` tried in order. A provider with no key is skipped. Lookup
   * gathers data, write composes the answer, narrate writes the card text (ADR 0011).
   */
  LLM_LOOKUP_MODELS: modelList(LOOKUP_MODELS),
  LLM_WRITE_MODELS: modelList(WRITE_MODELS),
  LLM_NARRATE_MODELS: modelList(NARRATE_MODELS),
  /** Limits of one key for a model, replacing the table in ai/limits.ts. */
  LLM_MODEL_LIMITS: modelLimits,
  LLM_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(300).default(60),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(6).default(3),
  /** Append every call to the JSONL ledger (stdout when the directory is not writable). */
  LLM_USAGE_LOG_ENABLED: bool.default(true),
  /** Ledger directory; defaults to DATA_DIR/llm_logs. */
  LLM_LEDGER_DIR: z.string().min(1).optional(),
  /** USD per day ceiling on top of the request/token budget; 0 = unlimited. */
  LLM_DAILY_BUDGET_USD: z.coerce.number().min(0).default(0),
  /** The Gemini key is billed: price calls at the paid rates so the USD ceiling can stop them. */
  LLM_GEMINI_PAID: bool.default(false),
  /** A lower daily limit, per key, for every model of a provider, when an account allows less. */
  LLM_GROQ_RPD: z.coerce.number().int().min(1).optional(),
  LLM_GROQ_TPD: z.coerce.number().int().min(1).optional(),
  /** Gemini limits are per key. RPD and RPM only lower a model's figure; TPD gates only when set. */
  LLM_GEMINI_RPD: z.coerce.number().int().min(1).optional(),
  LLM_GEMINI_TPD: z.coerce.number().int().min(1).optional(),
  LLM_GEMINI_RPM: z.coerce.number().int().min(1).optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * A paid key must have a ceiling that works: no USD limit means unlimited spend, and a model
 * without a paid price would be counted as free and never reach the limit.
 */
function checkPaidGemini(env: Env, ctx: z.RefinementCtx): void {
  if (!env.LLM_GEMINI_PAID) return;
  if (env.LLM_DAILY_BUDGET_USD === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['LLM_DAILY_BUDGET_USD'],
      message: 'must be above 0 when LLM_GEMINI_PAID is true',
    });
  }
  for (const name of ['LLM_LOOKUP_MODELS', 'LLM_WRITE_MODELS', 'LLM_NARRATE_MODELS'] as const) {
    for (const ref of env[name]) {
      if (ref.provider === 'gemini' && !resolvePrice(ref.model, PAID_GEMINI_PRICES)) {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: `lists ${ref.model}, which has no paid price, so LLM_GEMINI_PAID cannot be true`,
        });
      }
    }
  }
}

const checkedEnvSchema = envSchema.superRefine(checkPaidGemini);

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

const CHAT_LISTS = 'LLM_LOOKUP_MODELS and LLM_WRITE_MODELS';

/** Settings that were read before the model lists, each with what replaces it. */
const REPLACED: Readonly<Record<string, string>> = {
  LLM_AGENT_PROVIDERS: CHAT_LISTS,
  LLM_NARRATE_PROVIDERS: 'LLM_NARRATE_MODELS',
  LLM_MODEL_AGENT: CHAT_LISTS,
  LLM_MODEL_NARRATE: 'LLM_NARRATE_MODELS',
  LLM_FALLBACK_MODEL: 'LLM_LOOKUP_MODELS, LLM_WRITE_MODELS and LLM_NARRATE_MODELS',
  LLM_GEMINI_MODEL_AGENT: CHAT_LISTS,
  LLM_GEMINI_MODEL_NARRATE: 'LLM_NARRATE_MODELS',
};

/**
 * Parses `source` (normally process.env). Unknown variables are ignored; bad and replaced ones are
 * all listed.
 */
export function loadEnv(source: Record<string, string | undefined>): Env {
  // Empty strings (an unset line in a .env file) count as unset so defaults apply.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const replaced = Object.entries(REPLACED)
    .filter(([name]) => cleaned[name] !== undefined)
    .map(([name, by]) => `${name}: no longer read; use ${by} (a comma list of provider:model)`);
  const parsed = checkedEnvSchema.safeParse(cleaned);
  if (!parsed.success || replaced.length > 0) {
    const issues = parsed.success
      ? []
      : parsed.error.issues.map((i) => `${i.path.join('.') || '(env)'}: ${i.message}`);
    throw new EnvError([...replaced, ...issues]);
  }
  // Swagger's routes are served outside the guards, so a switched-off demo must not register them.
  return parsed.data.PUBLIC_DEMO ? parsed.data : { ...parsed.data, DOCS_ENABLED: false };
}
