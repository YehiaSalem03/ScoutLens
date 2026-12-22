/**
 * Environment contract, validated once at boot.
 *
 * Design position: a misconfigured process must refuse to start with a message naming
 * every bad variable, not fail on the first request. The schema also holds the safe
 * defaults: DATA_SCOPE defaults to `pl1516` and never to a larger scope (the Premier
 * League season is the demo; bigger scopes are an explicit opt-in, docs/DATA_EXPANSION.md).
 */
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { PAID_GEMINI_PRICES, resolvePrice } from '../ai/llm/pricing';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

/** A comma list of provider ids ("gemini,groq"): order is the fallback order; an unknown id fails boot. */
const providerList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((v) =>
      v
        .split(',')
        .map((p) => p.trim().toLowerCase())
        .filter((p) => p !== ''),
    )
    .pipe(z.array(z.enum(['groq', 'gemini'])).min(1));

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
  /** Groq key; blank leaves Groq out of the provider chain. Secret: never logged or returned. */
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_BASE_URL: z.url().default('https://api.groq.com/openai/v1'),
  /**
   * Gemini keys; blank ones are skipped and none leaves Gemini out of the chain. Each key is its
   * own rotation slot (`gemini#0` for the base key, `gemini#N` for `_N`). Secrets: never logged.
   */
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
  /** Model for narration and Ask-why (strict json_schema on Groq). */
  LLM_MODEL_NARRATE: z.string().min(1).default('openai/gpt-oss-20b'),
  /** Model for chat and investigate (tool calling). */
  LLM_MODEL_AGENT: z.string().min(1).default('openai/gpt-oss-120b'),
  /** Gemini model, used for both roles unless the per-role variables below are set. */
  LLM_FALLBACK_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  LLM_GEMINI_MODEL_AGENT: z.string().min(1).optional(),
  LLM_GEMINI_MODEL_NARRATE: z.string().min(1).optional(),
  /**
   * Provider order per role (first is tried first). A provider with no key is skipped. Chat and
   * investigate go Gemini first because Groq's free tier allows only 8K tokens a minute (ADR 0011).
   */
  LLM_AGENT_PROVIDERS: providerList('gemini,groq'),
  LLM_NARRATE_PROVIDERS: providerList('groq,gemini'),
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
  /** Per-organisation provider limits change; override the tunables defaults here. */
  LLM_GROQ_RPD: z.coerce.number().int().min(1).optional(),
  LLM_GROQ_TPD: z.coerce.number().int().min(1).optional(),
  /** Gemini limits are per key. RPD gates the day (stops at 80%); TPD gates only when set. */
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
  const unpriced = new Set<string>();
  for (const role of ['LLM_GEMINI_MODEL_AGENT', 'LLM_GEMINI_MODEL_NARRATE'] as const) {
    const model = env[role] ?? env.LLM_FALLBACK_MODEL;
    if (!resolvePrice(model, PAID_GEMINI_PRICES)) {
      unpriced.add(env[role] ? role : 'LLM_FALLBACK_MODEL');
    }
  }
  for (const name of unpriced) {
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: 'names a model with no paid price, so LLM_GEMINI_PAID cannot be true',
    });
  }
}

const checkedEnvSchema = envSchema.superRefine(checkPaidGemini);

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

/** Parses `source` (normally process.env). Unknown variables are ignored; bad ones are all listed. */
export function loadEnv(source: Record<string, string | undefined>): Env {
  // Empty strings (an unset line in a .env file) count as unset so defaults apply.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = checkedEnvSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new EnvError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(env)'}: ${i.message}`),
    );
  }
  // Swagger's routes are served outside the guards, so a switched-off demo must not register them.
  return parsed.data.PUBLIC_DEMO ? parsed.data : { ...parsed.data, DOCS_ENABLED: false };
}
