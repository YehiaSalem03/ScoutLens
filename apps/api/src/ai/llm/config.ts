/**
 * Turns the validated Env into the LLM layer's configuration.
 *
 * Design position: one place knows provider order per role (agent: Gemini then Groq; narration:
 * Groq then Gemini), which Gemini keys exist (one rotation slot each), which models serve which role, and how each model wants its parameters. Everything the client
 * does is driven by this object, so tests build it directly and never touch process.env.
 * Only providers with a key are in the chain; an empty chain disables AI cleanly.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Env } from '../../config/env';
import { PAID_GEMINI_TABLE, type PriceTable } from './pricing';
import type { ProviderLimit } from './usage-ledger';
import type { LlmRole, ProviderId, TransportRequest } from './types';

/** One API key as its own rotation slot. `slot` is a non-secret id ("groq", "gemini#2"); never the key. */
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
  models: Record<LlmRole, string>;
}

export interface LlmConfig {
  enabled: boolean;
  /** Every provider that has a key, in a fixed order (Groq, Gemini). Order of use is `order`. */
  providers: ProviderConfig[];
  /** Per role, provider ids in the order they are tried. A role absent here uses `providers` order. */
  order?: Partial<Record<LlmRole, readonly ProviderId[]>>;
  timeoutMs: number;
  maxRetries: number;
  ledgerDir: string | null;
  /** Daily limits, per key slot. */
  limits: Record<ProviderId, ProviderLimit>;
  /** Requests per minute per key slot; a provider absent here is not paced locally (Groq retries on its 429). */
  rpm?: Partial<Record<ProviderId, number>>;
  stopFraction: number;
  dailyBudgetUsd: number;
  /** Price table when it is not the default free-tier one. */
  prices?: PriceTable;
  breaker: { failureThreshold: number; openMs: number };
}

/** The key slots of a provider: its `keys`, or one slot named after the provider. */
export function slotsOf(provider: ProviderConfig): ProviderKey[] {
  return provider.keys ?? [{ slot: provider.id, apiKey: provider.apiKey }];
}

/** Gemini keys in slot order: `GEMINI_API_KEY` is slot 0, `GEMINI_API_KEY_N` is slot N. Blank ones are skipped. */
function geminiKeys(env: Env): ProviderKey[] {
  const named: Array<[number, string | undefined]> = [
    [0, env.GEMINI_API_KEY],
    [1, env.GEMINI_API_KEY_1],
    [2, env.GEMINI_API_KEY_2],
    [3, env.GEMINI_API_KEY_3],
    [4, env.GEMINI_API_KEY_4],
    [5, env.GEMINI_API_KEY_5],
    [6, env.GEMINI_API_KEY_6],
    [7, env.GEMINI_API_KEY_7],
    [8, env.GEMINI_API_KEY_8],
    [9, env.GEMINI_API_KEY_9],
  ];
  return named.flatMap(([n, apiKey]) =>
    apiKey?.trim() ? [{ slot: `gemini#${n}`, apiKey: apiKey.trim() }] : [],
  );
}

export function llmConfigFromEnv(env: Env): LlmConfig {
  const providers: ProviderConfig[] = [];
  if (env.GROQ_API_KEY) {
    providers.push({
      id: 'groq',
      apiKey: env.GROQ_API_KEY,
      baseURL: env.GROQ_BASE_URL,
      models: { narrate: env.LLM_MODEL_NARRATE, agent: env.LLM_MODEL_AGENT },
    });
  }
  const gemini = geminiKeys(env);
  if (gemini[0]) {
    providers.push({
      id: 'gemini',
      apiKey: gemini[0].apiKey,
      keys: gemini,
      baseURL: env.GEMINI_BASE_URL,
      models: {
        narrate: env.LLM_GEMINI_MODEL_NARRATE ?? env.LLM_FALLBACK_MODEL,
        agent: env.LLM_GEMINI_MODEL_AGENT ?? env.LLM_FALLBACK_MODEL,
      },
    });
  }
  const keyed = new Set(providers.map((p) => p.id));
  const inOrder = (ids: readonly ProviderId[]): ProviderId[] => [
    ...new Set(ids.filter((id) => keyed.has(id))),
  ];
  const t = TUNABLES.ai;
  return {
    enabled: env.AI_ENABLED,
    providers,
    order: {
      agent: inOrder(env.LLM_AGENT_PROVIDERS),
      narrate: inOrder(env.LLM_NARRATE_PROVIDERS),
    },
    timeoutMs: env.LLM_TIMEOUT_SECONDS * 1000,
    maxRetries: env.LLM_MAX_RETRIES,
    ledgerDir: env.LLM_USAGE_LOG_ENABLED
      ? (env.LLM_LEDGER_DIR ?? `${env.DATA_DIR}/llm_logs`)
      : null,
    limits: {
      groq: {
        requestsPerDay: env.LLM_GROQ_RPD ?? t.groqRequestsPerDay.value,
        tokensPerDay: env.LLM_GROQ_TPD ?? t.groqTokensPerDay.value,
      },
      gemini: {
        requestsPerDay: env.LLM_GEMINI_RPD ?? t.geminiRequestsPerDay.value,
        // Google meters requests, not tokens per day: a token cap only applies when asked for.
        tokensPerDay: env.LLM_GEMINI_TPD ?? null,
      },
    },
    rpm: { gemini: env.LLM_GEMINI_RPM ?? t.geminiRequestsPerMinute.value },
    stopFraction: t.budgetStopFraction.value,
    dailyBudgetUsd: env.LLM_DAILY_BUDGET_USD,
    ...(env.LLM_GEMINI_PAID ? { prices: PAID_GEMINI_TABLE } : {}),
    breaker: { failureThreshold: t.breakerFailureThreshold.value, openMs: t.breakerOpenMs.value },
  };
}

/** The providers to try for a role, in order. A provider the role's list leaves out is not used for it. */
export function chainFor(config: LlmConfig, role: LlmRole): ProviderConfig[] {
  const ids = config.order?.[role];
  if (!ids) return config.providers;
  return ids.flatMap((id) => config.providers.filter((p) => p.id === id));
}

export interface ModelProfile {
  tokenParam: TransportRequest['tokenParam'];
  reasoningEffort?: TransportRequest['reasoningEffort'];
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
 */
export function modelProfile(provider: ProviderId, model: string): ModelProfile {
  if (model.startsWith('openai/gpt-oss')) {
    return {
      tokenParam: 'max_completion_tokens',
      reasoningEffort: 'low',
      strictSchema: provider === 'groq' && GROQ_STRICT_MODELS.some((m) => model.startsWith(m)),
    };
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
