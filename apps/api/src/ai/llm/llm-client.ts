/**
 * The LLM client: role model lists, key rotation, retry, JSON extraction, circuit breaker, budget,
 * ledger.
 *
 * Design position: the only file allowed to import `openai` (ESLint no-restricted-imports).
 * Every provider is reached through an explicit `baseURL` with SDK `maxRetries: 0`, because
 * a blank base-URL env var reaches the SDK as an empty string and silently breaks every
 * call, and because SDK retries multiply with ours. A call follows the role's model list. Each
 * model takes its keys in strict turn (1, 2, 3, 1): the turn is taken when the request leaves, so
 * requests sent together use different keys, and it moves on from whichever key answered. A lane is
 * one key with one model, and breaker, daily gate, per-minute pacing and 429 rest are all per lane,
 * so a spent lane hands over to the model's next key at once and only then to the next model. A
 * lane that is over budget, circuit-open, resting or failing is skipped so the user gets an answer
 * or a prompt, honest `LlmUnavailableError`, never a hang. Only slot ids ("gemini#2") and model
 * names are ever logged or recorded, never a key. Every attempt that reaches a provider is metered,
 * including ones whose JSON the caller later rejects. A ledger failure never fails the call (see
 * UsageLedger).
 */
import OpenAI from 'openai';
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { modelProfile, slotsOf, type LlmConfig, type ProviderConfig } from './config';
import { CircuitBreaker } from './circuit-breaker';
import { nextDayStart } from './days';
import { extractJson } from './json-extract';
import { estimateCost } from './pricing';
import { isDailyQuota, isRateLimited, retryAfterMs, withRetry } from './retry';
import {
  BUDGET_REASON,
  LlmOutputError,
  LlmProviderError,
  LlmUnavailableError,
  laneId,
  modelKey,
  type LlmKind,
  type LlmMessage,
  type LlmResult,
  type LlmRole,
  type LlmToolSpec,
  type LlmTransport,
  type LlmUsage,
  type ModelRef,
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

/** One key with one model. */
interface Lane {
  provider: ProviderConfig;
  slot: string;
  apiKey: string;
  model: string;
  /** `<slot>|<model>`. */
  id: string;
  /** Position of the key in its provider's list. */
  index: number;
}

/** A lane left out after a 429, until `until`. */
interface Rest {
  until: number;
  /** The daily quota is spent, as opposed to a short window. */
  daily: boolean;
}

const MINUTE_MS = 60_000;
/** A 429 that names no wait is treated as the per-minute window. */
const DEFAULT_COOLDOWN_MS = 60_000;

export interface CompleteRequest {
  /** One key may take this long before the next is asked. For a request a light model answers fast. */
  attemptMs?: number;
  /**
   * Most time to spend on this request over all models, in ms, for a person who is waiting.
   * Models found slow or overloaded are passed over for a short while.
   */
  budgetMs?: number;
  /** With a budget: how long one model may take before it is stopped and the next is asked. */
  modelMs?: number;
  /**
   * With a budget: stop at the first model that fails or is overloaded, so nobody waits on two. One
   * whose day is used up costs no time, so the next is still asked.
   */
  oneTry?: boolean;
  /** The model to ask first, such as the one that has just answered in time. */
  prefer?: string;
  /** Ask only these models of the role's list. */
  only?: readonly string[];
  /** Leave these models of the role's list out. */
  skip?: readonly string[];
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
/** Stands for the reply to a request that timed out. */
const UNANSWERED: TransportResponse = {
  content: null,
  toolCalls: [],
  usage: null,
  finishReason: null,
  model: '',
};

/**
 * Google's OpenAI endpoint wraps its error body in an array, which the SDK reads as no body at all
 * and so loses the quota name and the retry delay. The first entry is handed on as the body.
 */
const unwrapErrorArray: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.ok) return res;
  let body = await res.text();
  try {
    const parsed: unknown = JSON.parse(body);
    if (Array.isArray(parsed)) body = JSON.stringify(parsed[0] ?? {});
  } catch {
    // not JSON: pass it on as it came
  }
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
};

/** Default transport over the OpenAI SDK; `baseURL` is always explicit. */
export const openAiTransportFactory: TransportFactory = (provider, config) => {
  const sdk = new OpenAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseURL,
    maxRetries: 0,
    timeout: config.timeoutMs,
    fetch: unwrapErrorArray,
  });
  return {
    async complete(req) {
      const body: Record<string, unknown> = {
        model: req.model,
        messages: req.messages.map((m) => toOpenAiMessage(m, provider.id, req.model)),
        [req.tokenParam]: req.maxOutputTokens,
      };
      if (req.reasoningEffort) body['reasoning_effort'] = req.reasoningEffort;
      if (req.reasoningFormat) body['reasoning_format'] = req.reasoningFormat;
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
 * Gemini 3 rejects tool-call history without a thought signature. A call carries its own, which goes
 * back only to the model that made it; a call from another model or provider (a mid-turn hand-over)
 * gets the placeholder Google documents for history from a different model.
 */
export const FOREIGN_THOUGHT_SIGNATURE = 'skip_thought_signature_validator';

function signatureOf(call: object): { signature?: string } {
  const sig = (call as { extra_content?: { google?: { thought_signature?: unknown } } })
    .extra_content?.google?.thought_signature;
  return typeof sig === 'string' ? { signature: sig } : {};
}

export function toOpenAiMessage(
  m: LlmMessage,
  provider: ProviderId,
  model: string,
): Record<string, unknown> {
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
                      google: {
                        thought_signature:
                          c.model === model && c.signature !== undefined
                            ? c.signature
                            : FOREIGN_THOUGHT_SIGNATURE,
                      },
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

/** Below this much time left, starting another request only wastes one of the day's. */
const MIN_ATTEMPT_MS = 1_000;
/** How long a model that hangs or refuses is passed over: long enough to spare the next few requests. */
const BUSY_MODEL_MS = 30_000;
/** With less time than this left, the next model would be cut off and its request wasted. */
const MIN_MODEL_MS = 8_000;
/** Refusals ("high demand") from different keys before a model counts as overloaded. */
const REFUSALS_TO_REST = 2;

/** One error for several models: what the providers said when any was asked, else the first reason. */
function joined(errors: readonly unknown[]): unknown {
  const asked = errors.filter((e) => e instanceof LlmProviderError);
  if (asked.length === 0) return errors[0];
  return new LlmProviderError(
    asked.map((e) => e.message).join('; '),
    asked.flatMap((e) => e.causes),
  );
}

export class LlmClient {
  private readonly breakers = new Map<string, CircuitBreaker>();
  private readonly transports = new Map<string, LlmTransport>();
  /** Lane id -> its rest after a 429. */
  private readonly rests = new Map<string, Rest>();
  /** Lane id -> epoch ms of its requests in the last minute (per-key RPM pacing). */
  private readonly sent = new Map<string, number[]>();
  /**
   * `provider:model` -> until when it counts as overloaded. Being slow or refusing with a 5xx is the
   * model's state, not a key's, so every key of it is passed over. Only requests with a time budget
   * look at this: they have something else to fall back on.
   */
  private readonly busy = new Map<string, number>();
  /** `provider:model` -> where the next request starts in the key list. */
  private readonly cursor = new Map<string, number>();
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly factory: TransportFactory;
  private readonly now: () => number;

  constructor(private readonly deps: LlmClientDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.factory = deps.transportFactory ?? openAiTransportFactory;
    this.now = deps.now ?? Date.now;
    for (const lane of this.allLanes()) {
      this.breakers.set(
        lane.id,
        new CircuitBreaker({ ...deps.config.breaker, ...(deps.now ? { now: deps.now } : {}) }),
      );
    }
  }

  private providerOf(ref: ModelRef): ProviderConfig | undefined {
    return this.deps.config.providers.find((p) => p.id === ref.provider);
  }

  /** Every lane any role can use, once each. */
  private allLanes(): Lane[] {
    const lanes = new Map<string, Lane>();
    for (const ref of Object.values(this.deps.config.models).flat()) {
      const provider = this.providerOf(ref);
      if (!provider) continue;
      for (const [index, k] of slotsOf(provider).entries()) {
        const id = laneId(k.slot, ref.model);
        lanes.set(id, { provider, ...k, model: ref.model, id, index });
      }
    }
    return [...lanes.values()];
  }

  /**
   * The model's lanes, the one whose turn it is first. A new process carries on after the key that
   * answered last, as the ledger recorded it.
   */
  private lanesOf(ref: ModelRef): Lane[] {
    const provider = this.providerOf(ref);
    if (!provider) return [];
    const keys = slotsOf(provider);
    let start = this.cursor.get(modelKey(ref));
    if (start === undefined) {
      const last = this.deps.ledger.lastSlot(ref.provider, ref.model);
      start = keys.findIndex((k) => k.slot === last) + 1;
      this.cursor.set(modelKey(ref), start);
    }
    return keys.map((_, i) => {
      const index = (start + i) % keys.length;
      const k = keys[index] as { slot: string; apiKey: string };
      return { provider, ...k, model: ref.model, id: laneId(k.slot, ref.model), index };
    });
  }

  /** Whether a call could go out right now, and if not, the honest reason. */
  availability(): Availability {
    const { config, ledger } = this.deps;
    if (!config.enabled)
      return { available: false, reason: 'AI is switched off.', code: 'disabled' };
    const lanes = this.allLanes();
    if (lanes.length === 0) {
      return { available: false, reason: 'No AI provider is configured.', code: 'not_configured' };
    }
    const open = (l: Lane) => this.breakers.get(l.id)?.state() === 'open';
    const usable = lanes.some(
      (l) => !open(l) && !this.spentForDay(l.slot, l.model) && ledger.hasBudget(l.slot, l.model),
    );
    if (usable) return { available: true, reason: null, code: 'ok' };
    return lanes.every(open)
      ? { available: false, reason: CIRCUIT_REASON, code: 'circuit_open' }
      : { available: false, reason: BUDGET_REASON, code: 'budget' };
  }

  /** True when a request for the role could go to one of these models now, without a wait. */
  freeNow(role: LlmRole, models: readonly string[]): boolean {
    if (!this.deps.config.enabled) return false;
    return this.deps.config.models[role].some(
      (ref) =>
        models.includes(ref.model) &&
        (this.busy.get(modelKey(ref)) ?? 0) <= this.now() &&
        this.lanesOf(ref).some((lane) => this.usable(lane)),
    );
  }

  /** True while the provider has said this lane's daily quota is used up. */
  spentForDay(slot: string, model: string): boolean {
    const rest = this.rests.get(laneId(slot, model));
    return rest !== undefined && rest.daily && rest.until > this.now();
  }

  /** The breakers behind an id: a lane, a slot, a provider or a `provider:model`. */
  private breakersOf(id: string): CircuitBreaker[] {
    return this.allLanes()
      .filter((l) => [l.id, l.slot, l.provider.id, `${l.provider.id}:${l.model}`].includes(id))
      .map((l) => this.breakers.get(l.id) as CircuitBreaker);
  }

  /** A lane's state, or a group's: open only when every lane in it is open. */
  breakerState(id: string): ReturnType<CircuitBreaker['state']> {
    const states = this.breakersOf(id).map((b) => b.state());
    if (states.length === 0) return 'closed';
    if (states.every((s) => s === 'open')) return 'open';
    return states.includes('half_open') && !states.includes('closed') ? 'half_open' : 'closed';
  }

  breakerReopensAt(id: string): number | null {
    const times = this.breakersOf(id).map((b) => b.reopensAt());
    if (times.length === 0 || times.some((t) => t === null)) return null;
    return Math.min(...(times as number[]));
  }

  /** Ms until the lane may be called again (its 429 rest or its per-minute window), 0 when free. */
  private waitFor(lane: Lane): { ms: number; daily: boolean } {
    const now = this.now();
    let ms = 0;
    let daily = false;
    const rest = this.rests.get(lane.id);
    if (rest) {
      if (rest.until > now) ({ ms, daily } = { ms: rest.until - now, daily: rest.daily });
      else this.rests.delete(lane.id);
    }
    const limit = this.deps.config.limits[`${lane.provider.id}:${lane.model}`];
    const perMinute = limit?.perMinute ?? null;
    if (perMinute !== null) {
      const times = (this.sent.get(lane.id) ?? []).filter((t) => now - t < MINUTE_MS);
      this.sent.set(lane.id, times);
      const oldest = times[0];
      if (times.length >= perMinute && oldest !== undefined)
        ms = Math.max(ms, oldest + MINUTE_MS - now);
    }
    return { ms, daily };
  }

  private usable(lane: Lane): boolean {
    return (
      this.breakers.get(lane.id)?.state() !== 'open' &&
      this.deps.ledger.hasBudget(lane.slot, lane.model) &&
      this.waitFor(lane).ms === 0
    );
  }

  /**
   * A 429 rests the lane for as long as the provider asks (about a minute if it does not say). A
   * spent quota with no wait named lasts until the provider's next day.
   */
  private rest(lane: Lane, err: unknown): void {
    const now = this.now();
    const limited = isRateLimited(err);
    const daily = !limited || isDailyQuota(err);
    const asked = retryAfterMs(err);
    const until =
      asked !== null
        ? now + Math.max(asked, 1_000)
        : daily
          ? nextDayStart(lane.provider.id, now)
          : now + DEFAULT_COOLDOWN_MS;
    this.rests.set(lane.id, { until, daily });
  }

  async complete(req: CompleteRequest): Promise<LlmResult> {
    const { config } = this.deps;
    if (!config.enabled) throw new LlmUnavailableError('AI is switched off.', 'disabled');
    if (config.providers.length === 0) {
      throw new LlmUnavailableError('No AI provider is configured.', 'not_configured');
    }
    const refs = config.models[req.role].filter(
      (r) =>
        this.providerOf(r) && (req.only?.includes(r.model) ?? true) && !req.skip?.includes(r.model),
    );
    if (refs.length === 0) {
      throw new LlmUnavailableError(
        'No AI provider with a key is listed for this role.',
        'not_configured',
      );
    }
    const preferred = [
      ...refs.filter((r) => r.model === req.prefer),
      ...refs.filter((r) => r.model !== req.prefer),
    ];
    if (req.budgetMs === undefined) return this.inTurn(req, preferred, null);
    return this.oneByOne(req, preferred, this.now() + req.budgetMs);
  }

  /**
   * One model at a time: a slow one is stopped before the next is asked, because each request
   * comes out of a small daily allowance.
   */
  private async oneByOne(
    req: CompleteRequest,
    refs: readonly ModelRef[],
    deadline: number,
  ): Promise<LlmResult> {
    const errors: unknown[] = [];
    for (const ref of refs) {
      if (errors.length > 0 && deadline - this.now() < MIN_MODEL_MS) break;
      try {
        return await this.inTurn(
          req,
          [ref],
          Math.min(deadline, this.now() + (req.modelMs ?? Infinity)),
        );
      } catch (e) {
        errors.push(e);
        const spent = e instanceof LlmUnavailableError && e.code === 'budget';
        if (req.oneTry && !spent) break;
      }
    }
    throw joined(errors);
  }

  /** The models in order, each over its keys in turn. */
  private async inTurn(
    req: CompleteRequest,
    refs: readonly ModelRef[],
    deadline: number | null,
  ): Promise<LlmResult> {
    const { ledger } = this.deps;
    const estimate = this.estimateTokens(req);
    const waitMax = TUNABLES.ai.rateLimitWaitMaxMs.value;
    let waitedForPacing = 0;
    const outOfTime = () => deadline !== null && deadline - this.now() < MIN_ATTEMPT_MS;

    for (;;) {
      const failures: Array<{ provider: ProviderId; lane: string; message: string }> = [];
      let skippedBudget = false;
      let skippedCircuit = false;
      let soonest: number | null = null;
      let skippedBusy = false;

      for (const [m, ref] of refs.entries()) {
        const passOver = () =>
          deadline !== null && (outOfTime() || (this.busy.get(modelKey(ref)) ?? 0) > this.now());
        let refusals = 0;
        // Read when the model is reached, so turns taken while waiting on another are seen.
        const lanes = this.lanesOf(ref);
        for (const [i, lane] of lanes.entries()) {
          // Asked again for each key: the one before may have shown the model to be overloaded.
          if (passOver()) {
            skippedBusy = true;
            break;
          }
          const breaker = this.breakers.get(lane.id) as CircuitBreaker;
          try {
            ledger.checkBudget(lane.slot, lane.model, estimate);
          } catch (e) {
            if (e instanceof LlmUnavailableError) {
              skippedBudget = true;
              continue;
            }
            throw e;
          }
          const wait = this.waitFor(lane);
          if (wait.ms > 0) {
            if (wait.daily && wait.ms > waitMax) skippedBudget = true;
            else soonest = soonest === null ? wait.ms : Math.min(soonest, wait.ms);
            continue;
          }
          if (!breaker.tryAcquire()) {
            skippedCircuit = true;
            continue;
          }
          // The turn is taken before the first await, so a request sent now gets the next key.
          this.cursor.set(modelKey(ref), lane.index + 1);
          try {
            // With another lane still usable, a rate limit hands over to it at once rather than
            // holding the user while this one's per-minute window resets.
            const canHandOver =
              lanes.slice(i + 1).some((next) => this.usable(next)) ||
              refs.slice(m + 1).some((r) => this.lanesOf(r).some((next) => this.usable(next)));
            const result = await this.callProvider(
              lane,
              req,
              canHandOver || deadline !== null ? 0 : undefined,
              deadline,
              // Another key is a better use of the time than this one again.
              deadline !== null || (req.attemptMs !== undefined && canHandOver),
            );
            breaker.onSuccess();
            return result;
          } catch (e) {
            // A rate limit is the free tier working as designed, not a dead provider: it must not
            // open the circuit and lock AI out for minutes after it has already lifted.
            if ((e as { status?: number }).status === 429) {
              breaker.release();
              this.rest(lane, e);
            } else {
              const status = (e as { status?: number }).status;
              // Slow or full is not broken. With a budget the next model steps in, so neither may
              // open the circuit, which would keep a strong model out for minutes.
              if (deadline !== null && (status === undefined || status >= 500)) breaker.release();
              else breaker.onFailure();
              // One request that never came back, or two keys refused, means the model is
              // overloaded for now. Another key would only spend another request on it.
              if (deadline !== null && (status === undefined || status >= 500)) {
                refusals += 1;
                if (status === undefined || refusals >= REFUSALS_TO_REST)
                  this.busy.set(modelKey(ref), this.now() + BUSY_MODEL_MS);
              }
            }
            const message = (e as Error).message;
            failures.push({ provider: lane.provider.id, lane: lane.id, message });
            this.deps.logger?.warn(`LLM lane ${lane.id} failed: ${message}`);
          }
        }
      }
      if (failures.length > 0) {
        throw new LlmProviderError(
          `All AI providers failed: ${failures.map((f) => `${f.lane}: ${f.message}`).join('; ')}`,
          failures.map((f) => ({ provider: f.provider, message: f.message })),
        );
      }
      if (skippedBusy) throw new LlmUnavailableError('The AI models are busy.', 'rate_limited');
      // Every usable lane is inside its per-minute window: a short wait beats refusing the user.
      if (soonest !== null) {
        // With a budget another model is asked instead of waiting for this one's window.
        if (deadline === null && waitedForPacing + soonest <= waitMax) {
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

  private transportFor(lane: Lane): LlmTransport {
    let t = this.transports.get(lane.slot);
    if (!t) {
      t = this.factory({ ...lane.provider, apiKey: lane.apiKey }, this.deps.config);
      this.transports.set(lane.slot, t);
    }
    return t;
  }

  private async callProvider(
    lane: Lane,
    req: CompleteRequest,
    rateLimitWaitMaxMs?: number,
    deadline: number | null = null,
    once = false,
  ): Promise<LlmResult> {
    const { provider, model } = lane;
    const profile = modelProfile(provider.id, model, req.role);
    const request: TransportRequest = {
      model,
      messages: req.messages,
      maxOutputTokens: req.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
      tokenParam: profile.tokenParam,
      timeoutMs: Math.min(
        this.deps.config.timeoutMs,
        req.attemptMs ?? Infinity,
        deadline === null ? Infinity : deadline - this.now(),
      ),
      ...(profile.reasoningEffort ? { reasoningEffort: profile.reasoningEffort } : {}),
      ...(profile.reasoningFormat ? { reasoningFormat: profile.reasoningFormat } : {}),
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(req.tools?.length ? { tools: req.tools } : {}),
    };
    if (req.structured && !req.tools?.length) {
      request.responseFormat = profile.strictSchema
        ? { type: 'json_schema', name: req.structured.name, schema: req.structured.schema }
        : { type: 'json_object' };
    }
    const transport = this.transportFor(lane);
    const fixed = new Set<string>();
    const { value, attempts } = await withRetry(
      () => {
        // Every request that leaves counts against the lane's per-minute window, retries included.
        this.sent.set(lane.id, [...(this.sent.get(lane.id) ?? []), this.now()]);
        return transport.complete({ ...request }).catch((e: unknown) => {
          // The provider counts a request we stopped waiting for, so the day's allowance must too.
          if ((e as { status?: number }).status === undefined)
            this.meter(lane, req, request, UNANSWERED);
          throw e;
        });
      },
      {
        maxRetries: once ? 0 : this.deps.config.maxRetries,
        sleep: this.sleep,
        ...(rateLimitWaitMaxMs !== undefined ? { rateLimitWaitMaxMs } : {}),
        adapt: (err) => adaptRequest(err, request, fixed),
      },
    );
    this.meter(lane, req, request, value);
    const toolCalls = value.toolCalls.map((c) => (c.signature ? { ...c, model } : c));
    return {
      ...value,
      toolCalls,
      provider: provider.id,
      slot: lane.slot,
      requestedModel: model,
      attempts,
    };
  }

  /** Records usage; when the provider reports none, a character estimate keeps the budget conservative. */
  private meter(
    lane: Lane,
    req: CompleteRequest,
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
    const { model } = lane;
    const cost = estimateCost(model, usage, this.deps.config.prices, (m) =>
      this.deps.logger?.warn(
        `LLM model "${m}" is not in the price table; cost recorded as 0 (priced: false).`,
      ),
    );
    this.deps.ledger.record({
      kind: req.kind,
      provider: lane.provider.id,
      slot: lane.slot,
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
