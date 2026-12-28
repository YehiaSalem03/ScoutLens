/**
 * Turns the validated Env into the LLM layer's configuration.
 *
 * Design position: one place knows which models serve each role and in what order, which
 * keys exist (one rotation slot each), what each model may use per key, and how each model wants its
 * parameters. Everything the client does is driven by this object, so tests build it directly and
 * never touch process.env. Only models of a provider with a key are listed; no key disables AI.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Env } from '../../config/env';
import { laneDefault, type RequestLimit } from '../limits';
import { PAID_GEMINI_TABLE, type PriceTable } from './pricing';
import {
  modelKey,
  type LaneLimit,
  type LlmRole,
  type ModelRef,
  type ProviderId,
  type TransportRequest,
} from './types';

/** One API key as its own rotation slot. `slot` is a non-secret id ("groq#1", "gemini#2"); never the key. */
export interface ProviderKey {
  slot: string;
  apiKey: string;
}

export interface ProviderConfig {
  id: ProviderId;
  /** The first key. With `keys` set, `keys` is what the client rotates over. */
  apiKey: string;
  /** Every key of this provider, one rotation slot each. Absent = one slot named after the provider. */
  keys?: ProviderKey[];
  /** Always passed to the SDK explicitly: a blank OPENAI_BASE_URL in compose is an empty string, not unset. */
  baseURL: string;
}

export interface LlmConfig {
  enabled: boolean;
  /** Every provider that has a key, in a fixed order (Groq, Gemini). Order of use is `models`. */
  providers: ProviderConfig[];
  /** Per role, the models in the order they are tried. */
  models: Record<LlmRole, readonly ModelRef[]>;
  timeoutMs: number;
  maxRetries: number;
  ledgerDir: string | null;
  /** Limits of one key, per `provider:model`. */
  limits: Record<string, LaneLimit>;
  dailyBudgetUsd: number;
  /** Price table when it is not the default free-tier one. */
  prices?: PriceTable;
  breaker: { failureThreshold: number; openMs: number };
}

/** The key slots of a provider: its `keys`, or one slot named after the provider. */
export function slotsOf(provider: ProviderConfig): ProviderKey[] {
  return provider.keys ?? [{ slot: provider.id, apiKey: provider.apiKey }];
}

const KEY_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** A provider's keys in slot order: the base key is slot 0, `_N` is slot N. Blank ones are skipped. */
function keysOf(env: Env, provider: ProviderId): ProviderKey[] {
  const name = provider === 'groq' ? 'GROQ_API_KEY' : 'GEMINI_API_KEY';
  const values = [env[name], ...KEY_NUMBERS.map((n) => env[`${name}_${n}`])];
  return values.flatMap((value, n) =>
    value?.trim() ? [{ slot: `${provider}#${n}`, apiKey: value.trim() }] : [],
  );
}

/** A model no table lists is assumed to be as limited as its provider's usual free tier. */
function unlistedLimit(provider: ProviderId): { perMinute: number | null; perDay: number } {
  const t = TUNABLES.ai;
  return provider === 'gemini'
    ? { perMinute: t.geminiRequestsPerMinute.value, perDay: t.geminiRequestsPerDay.value }
    : { perMinute: null, perDay: t.groqRequestsPerDay.value };
}

/**
 * `LLM_MODEL_LIMITS` sets a model exactly. The per-provider variables only lower the table's
 * figure, so one value for a whole provider cannot lift a small model past its own quota.
 */
function laneLimit(env: Env, ref: ModelRef): LaneLimit {
  const gemini = ref.provider === 'gemini';
  const exact: RequestLimit | undefined = env.LLM_MODEL_LIMITS[ref.model];
  const listed = laneDefault(ref.provider, ref.model) ?? unlistedLimit(ref.provider);
  const lower = (value: number, cap: number | undefined) =>
    cap === undefined ? value : Math.min(value, cap);
  const rpm = gemini ? env.LLM_GEMINI_RPM : undefined;
  return {
    perMinute:
      exact?.perMinute ?? (listed.perMinute === null ? null : lower(listed.perMinute, rpm)),
    perDay: exact?.perDay ?? lower(listed.perDay, gemini ? env.LLM_GEMINI_RPD : env.LLM_GROQ_RPD),
    tokensPerDay: gemini
      ? (env.LLM_GEMINI_TPD ?? null)
      : (env.LLM_GROQ_TPD ?? TUNABLES.ai.groqTokensPerDay.value),
    // A refused request costs nothing on a free key, so only a billed one keeps a margin.
    stopFraction: gemini && env.LLM_GEMINI_PAID ? TUNABLES.ai.budgetStopFraction.value : 1,
  };
}

export function llmConfigFromEnv(env: Env): LlmConfig {
  const providers: ProviderConfig[] = [];
  const urls = { groq: env.GROQ_BASE_URL, gemini: env.GEMINI_BASE_URL };
  for (const id of ['groq', 'gemini'] as const) {
    const keys = keysOf(env, id);
    if (keys[0]) providers.push({ id, apiKey: keys[0].apiKey, keys, baseURL: urls[id] });
  }
  const keyed = new Set(providers.map((p) => p.id));
  const listed = (refs: readonly ModelRef[]): ModelRef[] =>
    refs.filter((r) => keyed.has(r.provider));
  const models: LlmConfig['models'] = {
    lookup: listed(env.LLM_LOOKUP_MODELS),
    write: listed(env.LLM_WRITE_MODELS),
    narrate: listed(env.LLM_NARRATE_MODELS),
  };
  const t = TUNABLES.ai;
  return {
    enabled: env.AI_ENABLED,
    providers,
    models,
    timeoutMs: env.LLM_TIMEOUT_SECONDS * 1000,
    maxRetries: env.LLM_MAX_RETRIES,
    ledgerDir: env.LLM_USAGE_LOG_ENABLED
      ? (env.LLM_LEDGER_DIR ?? `${env.DATA_DIR}/llm_logs`)
      : null,
    limits: Object.fromEntries(
      Object.values(models)
        .flat()
        .map((ref) => [modelKey(ref), laneLimit(env, ref)]),
    ),
    dailyBudgetUsd: env.LLM_DAILY_BUDGET_USD,
    ...(env.LLM_GEMINI_PAID ? { prices: PAID_GEMINI_TABLE } : {}),
    breaker: { failureThreshold: t.breakerFailureThreshold.value, openMs: t.breakerOpenMs.value },
  };
}

export interface ModelProfile {
  tokenParam: TransportRequest['tokenParam'];
  reasoningEffort?: TransportRequest['reasoningEffort'];
  reasoningFormat?: TransportRequest['reasoningFormat'];
  /** Provider enforces the schema server-side (Groq `strict: true`). Otherwise JSON mode + zod. */
  strictSchema: boolean;
}

/** Models Groq documents for `strict: true` (console.groq.com/docs/structured-outputs, 8 Dec 2026). */
const GROQ_STRICT_MODELS = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

/**
 * Detects parameter shape by documented public prefix, never by one deployment's alias (an
 * alias match silently stops matching when someone points the env at another model). The
 * retry loop's `adapt` is the second line of defence for a name this table does not know.
 * gpt-oss needs a reasoning effort of low/medium/high (it rejects "none"); without a low
 * effort it spends the whole output budget on hidden reasoning and returns empty content.
 * Qwen thinks only when it writes an answer: a lookup has to be quick. More than low filled its
 * output limit before the answer was finished.
 */
export function modelProfile(provider: ProviderId, model: string, role?: LlmRole): ModelProfile {
  if (model.startsWith('openai/gpt-oss')) {
    return {
      tokenParam: 'max_completion_tokens',
      reasoningEffort: 'low',
      strictSchema: provider === 'groq' && GROQ_STRICT_MODELS.some((m) => model.startsWith(m)),
    };
  }
  if (model.startsWith('qwen/')) {
    if (role === 'write') {
      return {
        tokenParam: 'max_completion_tokens',
        reasoningEffort: 'low',
        reasoningFormat: 'hidden',
        strictSchema: false,
      };
    }
    return { tokenParam: 'max_completion_tokens', reasoningEffort: 'none', strictSchema: false };
  }
  // The strong Gemini models write better with some thinking, and hydrogen rejects `minimal`.
  if (/^gemini-(helium|4-hydrogen|3\.8-flash)/.test(model)) {
    return { tokenParam: 'max_tokens', reasoningEffort: 'low', strictSchema: false };
  }
  if (model.startsWith('gemini-2.5')) {
    return { tokenParam: 'max_tokens', reasoningEffort: 'none', strictSchema: false };
  }
  if (model.startsWith('gemini-')) {
    return { tokenParam: 'max_tokens', reasoningEffort: 'minimal', strictSchema: false };
  }
  if (/^(o1|o3|o4|gpt-5)/.test(model)) {
    return { tokenParam: 'max_completion_tokens', reasoningEffort: 'none', strictSchema: false };
  }
  return { tokenParam: 'max_tokens', strictSchema: false };
}
