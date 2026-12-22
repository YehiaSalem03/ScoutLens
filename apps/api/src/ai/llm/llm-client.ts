/**
 * The LLM client: provider chain, retry, JSON extraction, circuit breaker, budget, ledger.
 *
 * Design position: the only file allowed to import `openai` (ESLint no-restricted-imports).
 * Every provider is reached through an explicit `baseURL` with SDK `maxRetries: 0`, because
 * a blank base-URL env var reaches the SDK as an empty string and silently breaks every
 * call, and because SDK retries multiply with ours. Calls follow the role's provider order;
 * a provider with several keys (Gemini) is a set of key slots that are rotated per request.
 * Breaker, daily gate, per-minute pacing and 429 cool-down are all per slot, so one spent key
 * hands over to the next key at once and only then to the next provider. A slot that is over
 * budget, circuit-open, cooling or failing is skipped so the user gets an answer or a prompt,
 * honest `LlmUnavailableError`, never a hang. Only slot ids ("gemini#2") are ever logged or
 * recorded, never a key. Every attempt that reaches a provider is metered, including ones whose
 * JSON the caller later rejects. A ledger failure never fails the call (see UsageLedger).
 */
import OpenAI from 'openai';
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { chainFor, modelProfile, slotsOf, type LlmConfig, type ProviderConfig } from './config';
import { CircuitBreaker } from './circuit-breaker';
import { extractJson } from './json-extract';
import { estimateCost } from './pricing';
import { isRateLimited, retryAfterMs, withRetry } from './retry';
import {
  BUDGET_REASON,
  LlmOutputError,
  LlmProviderError,
  LlmUnavailableError,
  providerOfSlot,
  type LlmKind,
  type LlmMessage,
  type LlmResult,
  type LlmRole,
  type LlmToolSpec,
  type LlmTransport,
  type LlmUsage,
  type ProviderId,
  type TransportRequest,
  type TransportResponse,
} from './types';
import { UsageLedger } from './usage-ledger';

export const CIRCUIT_REASON = 'AI temporarily paused after repeated provider errors';

export interface LlmLogger {
  warn(message: string): void;
}

/** `provider.apiKey` is the key of the slot being called. */
export type TransportFactory = (provider: ProviderConfig, config: LlmConfig) => LlmTransport;

/** One key of one provider, as a chain entry. */
interface Attempt {
  provider: ProviderConfig;
  slot: string;
  apiKey: string;
}

const MINUTE_MS = 60_000;
/** A 429 that names no wait is treated as the per-minute window. */
const DEFAULT_COOLDOWN_MS = 60_000;

export interface CompleteRequest {
  kind: LlmKind;
  role: LlmRole;
  messages: LlmMessage[];
  tools?: LlmToolSpec[];
  /** Free text unless `structured` is set. Tool calls and structured output are not combined (Groq does not support it). */
  structured?: { name: string; schema: Record<string, unknown> };
  maxOutputTokens?: number;
  temperature?: number;
}

export interface LlmClientDeps {
  config: LlmConfig;
  ledger: UsageLedger;
  transportFactory?: TransportFactory;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  logger?: LlmLogger;
}

export interface Availability {
  available: boolean;
  reason: string | null;
  code: 'ok' | 'disabled' | 'not_configured' | 'budget' | 'circuit_open';
}

const DEFAULT_MAX_OUTPUT_TOKENS = 1024;

/** Default transport over the OpenAI SDK; `baseURL` is always explicit. */
export const openAiTransportFactory: TransportFactory = (provider, config) => {
  const sdk = new OpenAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseURL,
    maxRetries: 0,
    timeout: config.timeoutMs,
  });
  return {
    async complete(req) {
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages.map((m) => toOpenAiMessage(m, provider.id)),
        [req.tokenParam]: req.maxOutputTokens,
      };
      if (req.reasoningEffort) body['reasoning_effort'] = req.reasoningEffort;
      if (req.temperature !== undefined) body['temperature'] = req.temperature;
      if (req.tools?.length) {
        body['tools'] = req.tools.map((t) => ({
          type: 'function',
          function: { name: t.name, description: t.description, parameters: t.parameters },
        }));
      }
      if (req.responseFormat?.type === 'json_schema') {
        body['response_format'] = {
          type: 'json_schema',
          json_schema: {
            name: req.responseFormat.name,
            strict: true,
            schema: req.responseFormat.schema,
          },
        };
      } else if (req.responseFormat?.type === 'json_object') {
        body['response_format'] = { type: 'json_object' };
      }
      const res = await sdk.chat.completions.create(
        body as unknown as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
        { timeout: req.timeoutMs },
      );
      const choice = res.choices[0];
      const toolCalls = (choice?.message.tool_calls ?? []).flatMap((c) =>
        c.type === 'function'
          ? [
              {
                id: c.id,
                name: c.function.name,
                arguments: c.function.arguments,
                ...signatureOf(c),
              },
            ]
          : [],
      );
      return {
        content: choice?.message.content ?? null,
        toolCalls,
        usage: res.usage ? billedUsage(res.usage) : null,
        finishReason: choice?.finish_reason ?? null,
        model: res.model,
      } satisfies TransportResponse;
    },
  };
};

/**
 * Thinking tokens are billed as output, but Gemini does not document whether its OpenAI endpoint
 * puts them in completion_tokens or only in the total. Taking the larger reading cannot undercount.
 */
export function billedUsage(usage: OpenAI.CompletionUsage): LlmUsage {
  return {
    inputTokens: usage.prompt_tokens,
    outputTokens: Math.max(
      usage.completion_tokens,
      (usage.total_tokens ?? 0) - usage.prompt_tokens,
    ),
    cachedInputTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
  };
}

/**
 * Gemini 3 rejects tool-call history without a thought signature. Its own calls carry one, which is
 * sent back as given; a call another provider made (a mid-turn hand-over from Groq) has none, so it
 * gets the placeholder Google documents for history from a different model.
 */
export const FOREIGN_THOUGHT_SIGNATURE = 'skip_thought_signature_validator';

function signatureOf(call: object): { signature?: string } {
  const sig = (call as { extra_content?: { google?: { thought_signature?: unknown } } })
    .extra_content?.google?.thought_signature;
  return typeof sig === 'string' ? { signature: sig } : {};
}

export function toOpenAiMessage(m: LlmMessage, provider: ProviderId): Record<string, unknown> {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m.role === 'assistant') {
    return {
      role: 'assistant',
      content: m.content,
      ...(m.toolCalls?.length
        ? {
            tool_calls: m.toolCalls.map((c) => ({
              id: c.id,
              type: 'function',
              function: { name: c.name, arguments: c.arguments },
              ...(provider === 'gemini'
                ? {
                    extra_content: {
                      google: { thought_signature: c.signature ?? FOREIGN_THOUGHT_SIGNATURE },
                    },
                  }
                : {}),
            })),
          }
        : {}),
    };
  }
  return { role: m.role, content: m.content };
}

export class LlmClient {
  private readonly breakers = new Map<string, CircuitBreaker>();
  private readonly transports = new Map<string, LlmTransport>();
  /** Slot -> epoch ms until which it is skipped (after a 429). */
  private readonly cooldowns = new Map<string, number>();
  /** Slot -> epoch ms of its requests in the last minute (per-key RPM pacing). */
  private readonly sent = new Map<string, number[]>();
  /** Provider -> where the next request starts in its key list (round-robin). */
  private readonly cursor = new Map<ProviderId, number>();
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly factory: TransportFactory;
  private readonly now: () => number;

  constructor(private readonly deps: LlmClientDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.factory = deps.transportFactory ?? openAiTransportFactory;
    this.now = deps.now ?? Date.now;
    for (const p of deps.config.providers) {
      for (const k of slotsOf(p)) {
        this.breakers.set(
          k.slot,
          new CircuitBreaker({ ...deps.config.breaker, ...(deps.now ? { now: deps.now } : {}) }),
        );
      }
    }
  }

  /** Whether a call could go out right now, and if not, the honest reason. */
  availability(): Availability {
    const { config, ledger } = this.deps;
    if (!config.enabled)
      return { available: false, reason: 'AI is switched off.', code: 'disabled' };
    if (config.providers.length === 0) {
      return { available: false, reason: 'No AI provider is configured.', code: 'not_configured' };
    }
    const slots = config.providers.flatMap((p) => slotsOf(p).map((k) => k.slot));
    const usable = slots.filter(
      (slot) => this.breakers.get(slot)?.state() !== 'open' && ledger.hasBudget(slot),
    );
    if (usable.length > 0) return { available: true, reason: null, code: 'ok' };
    const allOpen = slots.every((slot) => this.breakers.get(slot)?.state() === 'open');
    return allOpen
      ? { available: false, reason: CIRCUIT_REASON, code: 'circuit_open' }
      : { available: false, reason: BUDGET_REASON, code: 'budget' };
  }

  /** The breakers behind an id: the slot itself, or every slot of a provider. */
  private breakersOf(id: string): CircuitBreaker[] {
    const exact = this.breakers.get(id);
    if (exact) return [exact];
    return [...this.breakers].filter(([slot]) => providerOfSlot(slot) === id).map(([, b]) => b);
  }

  /** A slot's state, or a provider's: open only when every key is open. */
  breakerState(idOrSlot: string): ReturnType<CircuitBreaker['state']> {
    const states = this.breakersOf(idOrSlot).map((b) => b.state());
    if (states.length === 0) return 'closed';
    if (states.every((s) => s === 'open')) return 'open';
    return states.includes('half_open') && !states.includes('closed') ? 'half_open' : 'closed';
  }

  breakerReopensAt(idOrSlot: string): number | null {
    const times = this.breakersOf(idOrSlot).map((b) => b.reopensAt());
    if (times.length === 0 || times.some((t) => t === null)) return null;
    return Math.min(...(times as number[]));
  }

  /** Round-robin: each request starts one key further along, and the rest follow in order. */
  private attemptsFor(chain: ProviderConfig[]): Attempt[] {
    return chain.flatMap((provider) => {
      const keys = slotsOf(provider);
      const start = (this.cursor.get(provider.id) ?? 0) % keys.length;
      this.cursor.set(provider.id, start + 1);
      return keys.map((_, i) => {
        const k = keys[(start + i) % keys.length] as { slot: string; apiKey: string };
        return { provider, slot: k.slot, apiKey: k.apiKey };
      });
    });
  }

  /** Ms until the slot may be called again: its 429 cool-down or its per-minute window, 0 when free. */
  private coolingMs(a: Attempt): number {
    const now = this.now();
    let wait = 0;
    const until = this.cooldowns.get(a.slot);
    if (until !== undefined) {
      if (until > now) wait = until - now;
      else this.cooldowns.delete(a.slot);
    }
    const rpm = this.deps.config.rpm?.[a.provider.id];
    if (rpm !== undefined) {
      const times = (this.sent.get(a.slot) ?? []).filter((t) => now - t < MINUTE_MS);
      this.sent.set(a.slot, times);
      const oldest = times[0];
      if (times.length >= rpm && oldest !== undefined)
        wait = Math.max(wait, oldest + MINUTE_MS - now);
    }
    return wait;
  }

  private usable(a: Attempt): boolean {
    return (
      this.breakers.get(a.slot)?.state() !== 'open' &&
      this.deps.ledger.hasBudget(a.slot) &&
      this.coolingMs(a) === 0
    );
  }

  /** A 429 keeps a key out until the provider says it lifts (about a minute if it says nothing); a spent quota until the next UTC day. */
  private coolDown(a: Attempt, err: unknown): void {
    const now = this.now();
    const nextDay = Date.UTC(
      new Date(now).getUTCFullYear(),
      new Date(now).getUTCMonth(),
      new Date(now).getUTCDate() + 1,
    );
    const asked = isRateLimited(err) ? (retryAfterMs(err) ?? DEFAULT_COOLDOWN_MS) : null;
    const until = asked === null ? nextDay : Math.min(nextDay, now + Math.max(asked, 1_000));
    this.cooldowns.set(a.slot, until);
  }

  async complete(req: CompleteRequest): Promise<LlmResult> {
    const { config, ledger } = this.deps;
    if (!config.enabled) throw new LlmUnavailableError('AI is switched off.', 'disabled');
    if (config.providers.length === 0) {
      throw new LlmUnavailableError('No AI provider is configured.', 'not_configured');
    }
    const chain = chainFor(config, req.role);
    if (chain.length === 0) {
      throw new LlmUnavailableError(
        'No AI provider with a key is listed for this role.',
        'not_configured',
      );
    }
    const attempts = this.attemptsFor(chain);
    const estimate = this.estimateTokens(req);
    let waitedForPacing = 0;

    for (;;) {
      const failures: Array<{ provider: ProviderId; slot: string; message: string }> = [];
      let skippedBudget = false;
      let skippedCircuit = false;
      let soonest: number | null = null;

      for (const [index, a] of attempts.entries()) {
        const breaker = this.breakers.get(a.slot) as CircuitBreaker;
        try {
          ledger.checkBudget(a.slot, estimate);
        } catch (e) {
          if (e instanceof LlmUnavailableError) {
            skippedBudget = true;
            continue;
          }
          throw e;
        }
        const cooling = this.coolingMs(a);
        if (cooling > 0) {
          soonest = soonest === null ? cooling : Math.min(soonest, cooling);
          continue;
        }
        if (!breaker.tryAcquire()) {
          skippedCircuit = true;
          continue;
        }
        try {
          // With another key or provider still usable, a rate limit hands over to it at once
          // rather than holding the user while this one's per-minute window resets.
          const canHandOver = attempts.slice(index + 1).some((next) => this.usable(next));
          const result = await this.callProvider(a, req, canHandOver ? 0 : undefined);
          breaker.onSuccess();
          return result;
        } catch (e) {
          // A rate limit is the free tier working as designed, not a dead provider: it must not
          // open the circuit and lock AI out for minutes after it has already lifted.
          const status = (e as { status?: number }).status;
          const paced = this.deps.config.rpm?.[a.provider.id] !== undefined;
          if (isRateLimited(e)) {
            breaker.release();
            // Groq (not paced) keeps its own retry-after wait; a paced key sits out its window.
            if (paced) this.coolDown(a, e);
          } else if (status === 429) {
            breaker.release();
            this.coolDown(a, e); // quota spent: out for the day
          } else breaker.onFailure();
          failures.push({ provider: a.provider.id, slot: a.slot, message: (e as Error).message });
          this.deps.logger?.warn(`LLM provider ${a.slot} failed: ${(e as Error).message}`);
        }
      }
      if (failures.length > 0) {
        throw new LlmProviderError(
          `All AI providers failed: ${failures.map((f) => `${f.slot}: ${f.message}`).join('; ')}`,
          failures.map((f) => ({ provider: f.provider, message: f.message })),
        );
      }
      // Every usable key is inside its per-minute window: a short wait beats refusing the user.
      if (soonest !== null) {
        if (waitedForPacing + soonest <= TUNABLES.ai.rateLimitWaitMaxMs.value) {
          waitedForPacing += soonest;
          await this.sleep(soonest + 50);
          continue;
        }
        throw new LlmUnavailableError(
          'The AI is at its rate limit; try again in a minute.',
          'rate_limited',
        );
      }
      if (skippedBudget) throw new LlmUnavailableError(BUDGET_REASON, 'budget');
      if (skippedCircuit) throw new LlmUnavailableError(CIRCUIT_REASON, 'circuit_open');
      throw new LlmUnavailableError('No AI provider is available.', 'not_configured');
    }
  }

  /**
   * Structured call: strict json_schema where the provider enforces it, JSON mode otherwise,
   * then fenced-JSON extraction and zod validation either way. A bad answer throws
   * LlmOutputError carrying the raw text so the caller (narration) can run its one repair.
   */
  async completeJson<S extends z.ZodType>(
    req: Omit<CompleteRequest, 'structured'> & { name: string; schema: S },
  ): Promise<{ data: z.infer<S>; result: LlmResult }> {
    const { name, schema, ...rest } = req;
    const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
    delete jsonSchema['$schema'];
    const result = await this.complete({ ...rest, structured: { name, schema: jsonSchema } });
    const raw = result.content ?? '';
    const extracted = extractJson(raw);
    if (!extracted.ok) {
      throw new LlmOutputError(`Model output is not JSON: ${extracted.error}`, raw);
    }
    const parsed = schema.safeParse(extracted.value);
    if (!parsed.success) {
      throw new LlmOutputError(`Model JSON failed the schema: ${parsed.error.message}`, raw);
    }
    return { data: parsed.data as z.infer<S>, result };
  }

  private estimateTokens(req: CompleteRequest): number {
    const chars = req.messages.reduce(
      (n, m) =>
        n +
        (m.content?.length ?? 0) +
        (m.role === 'assistant' ? JSON.stringify(m.toolCalls ?? []).length : 0),
      0,
    );
    return (
      Math.ceil(chars / TUNABLES.ai.charsPerTokenEstimate.value) +
      (req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS)
    );
  }

  private transportFor(a: Attempt): LlmTransport {
    let t = this.transports.get(a.slot);
    if (!t) {
      t = this.factory({ ...a.provider, apiKey: a.apiKey }, this.deps.config);
      this.transports.set(a.slot, t);
    }
    return t;
  }

  private async callProvider(
    a: Attempt,
    req: CompleteRequest,
    rateLimitWaitMaxMs?: number,
  ): Promise<LlmResult> {
    const provider = a.provider;
    const model = provider.models[req.role];
    const profile = modelProfile(provider.id, model);
    const request: TransportRequest = {
      model,
      messages: req.messages,
      maxOutputTokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      tokenParam: profile.tokenParam,
      timeoutMs: this.deps.config.timeoutMs,
      ...(profile.reasoningEffort ? { reasoningEffort: profile.reasoningEffort } : {}),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.tools?.length ? { tools: req.tools } : {}),
    };
    if (req.structured && !req.tools?.length) {
      request.responseFormat = profile.strictSchema
        ? { type: 'json_schema', name: req.structured.name, schema: req.structured.schema }
        : { type: 'json_object' };
    }
    const transport = this.transportFor(a);
    const fixed = new Set<string>();
    const { value, attempts } = await withRetry(
      () => {
        // Every request that leaves counts against the key's per-minute window, retries included.
        this.sent.set(a.slot, [...(this.sent.get(a.slot) ?? []), this.now()]);
        return transport.complete({ ...request });
      },
      {
        maxRetries: this.deps.config.maxRetries,
        sleep: this.sleep,
        ...(rateLimitWaitMaxMs !== undefined ? { rateLimitWaitMaxMs } : {}),
        adapt: (err) => adaptRequest(err, request, fixed),
      },
    );
    this.meter(a, req, model, request, value);
    return { ...value, provider: provider.id, requestedModel: model, attempts };
  }

  /** Records usage; when the provider reports none, a character estimate keeps the budget conservative. */
  private meter(
    a: Attempt,
    req: CompleteRequest,
    model: string,
    request: TransportRequest,
    res: TransportResponse,
  ): void {
    const per = TUNABLES.ai.charsPerTokenEstimate.value;
    const usage = res.usage ?? {
      inputTokens: Math.ceil(
        request.messages.reduce((n, m) => n + (m.content?.length ?? 0), 0) / per,
      ),
      outputTokens: Math.ceil((res.content?.length ?? 0) / per),
      cachedInputTokens: 0,
    };
    const cost = estimateCost(model, usage, this.deps.config.prices, (m) =>
      this.deps.logger?.warn(
        `LLM model "${m}" is not in the price table; cost recorded as 0 (priced: false).`,
      ),
    );
    this.deps.ledger.record({
      kind: req.kind,
      provider: a.provider.id,
      slot: a.slot,
      model,
      priced: cost.priced,
      freeTier: cost.freeTier,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cachedInputTokens: usage.cachedInputTokens,
      costInputUsd: cost.costInputUsd,
      costOutputUsd: cost.costOutputUsd,
      costUsd: cost.costUsd,
      rates: cost.rates,
    });
  }
}

/**
 * The API's own 400 about a parameter the model does not take: swap or drop it and retry
 * once per fix. Guards against a model this repo's profile table has not met.
 */
export function adaptRequest(err: unknown, request: TransportRequest, fixed: Set<string>): boolean {
  const e = err as { status?: number; message?: string };
  if (e.status !== 400) return false;
  const msg = (e.message ?? '').toLowerCase();
  if (
    msg.includes('max_completion_tokens') &&
    request.tokenParam === 'max_tokens' &&
    !fixed.has('tok')
  ) {
    fixed.add('tok');
    request.tokenParam = 'max_completion_tokens';
    return true;
  }
  if (
    msg.includes('max_tokens') &&
    !msg.includes('max_completion_tokens') &&
    request.tokenParam === 'max_completion_tokens' &&
    !fixed.has('tok')
  ) {
    fixed.add('tok');
    request.tokenParam = 'max_tokens';
    return true;
  }
  if (msg.includes('reasoning_effort') && !fixed.has('reason')) {
    fixed.add('reason');
    if (msg.includes('required') && !request.reasoningEffort) request.reasoningEffort = 'low';
    else delete request.reasoningEffort;
    return true;
  }
  return false;
}
