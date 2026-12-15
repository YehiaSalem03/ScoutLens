/**
 * The LLM client: provider chain, retry, JSON extraction, circuit breaker, budget, ledger.
 *
 * Design position: the only file allowed to import `openai` (ESLint no-restricted-imports).
 * Every provider is reached through an explicit `baseURL` with SDK `maxRetries: 0`, because
 * a blank base-URL env var reaches the SDK as an empty string and silently breaks every
 * call, and because SDK retries multiply with ours. Calls run Groq first, then Gemini; a
 * provider that is over budget, circuit-open or failing is skipped so the user gets an
 * answer or a prompt, honest `LlmUnavailableError`, never a hang. Every attempt that
 * reaches a provider is metered, including ones whose JSON the caller later rejects.
 * A ledger failure never fails the call (see UsageLedger).
 */
import OpenAI from 'openai';
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { chainFor, modelProfile, type LlmConfig, type ProviderConfig } from './config';
import { CircuitBreaker } from './circuit-breaker';
import { extractJson } from './json-extract';
import { estimateCost } from './pricing';
import { isRateLimited, withRetry } from './retry';
import {
  LlmOutputError,
  LlmProviderError,
  LlmUnavailableError,
  type LlmKind,
  type LlmMessage,
  type LlmResult,
  type LlmRole,
  type LlmToolSpec,
  type LlmTransport,
  type ProviderId,
  type TransportRequest,
  type TransportResponse,
} from './types';
import { UsageLedger } from './usage-ledger';

export const CIRCUIT_REASON = 'AI temporarily paused after repeated provider errors';

export interface LlmLogger {
  warn(message: string): void;
}

export type TransportFactory = (provider: ProviderConfig, config: LlmConfig) => LlmTransport;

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
        usage: res.usage
          ? {
              inputTokens: res.usage.prompt_tokens,
              outputTokens: res.usage.completion_tokens,
              cachedInputTokens: res.usage.prompt_tokens_details?.cached_tokens ?? 0,
            }
          : null,
        finishReason: choice?.finish_reason ?? null,
        model: res.model,
      } satisfies TransportResponse;
    },
  };
};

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
  private readonly breakers = new Map<ProviderId, CircuitBreaker>();
  private readonly transports = new Map<ProviderId, LlmTransport>();
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly factory: TransportFactory;

  constructor(private readonly deps: LlmClientDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.factory = deps.transportFactory ?? openAiTransportFactory;
    for (const p of deps.config.providers) {
      this.breakers.set(
        p.id,
        new CircuitBreaker({ ...deps.config.breaker, ...(deps.now ? { now: deps.now } : {}) }),
      );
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
    const usable = config.providers.filter(
      (p) => this.breakers.get(p.id)?.state() !== 'open' && ledger.hasBudget(p.id),
    );
    if (usable.length > 0) return { available: true, reason: null, code: 'ok' };
    const allOpen = config.providers.every((p) => this.breakers.get(p.id)?.state() === 'open');
    return allOpen
      ? { available: false, reason: CIRCUIT_REASON, code: 'circuit_open' }
      : { available: false, reason: 'The daily AI budget has been used.', code: 'budget' };
  }

  breakerState(provider: ProviderId): ReturnType<CircuitBreaker['state']> {
    return this.breakers.get(provider)?.state() ?? 'closed';
  }

  breakerReopensAt(provider: ProviderId): number | null {
    return this.breakers.get(provider)?.reopensAt() ?? null;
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
    const failures: Array<{ provider: ProviderId; message: string }> = [];
    let skippedBudget = false;
    let skippedCircuit = false;
    const estimate = this.estimateTokens(req);

    for (const [index, provider] of chain.entries()) {
      const breaker = this.breakers.get(provider.id) as CircuitBreaker;
      try {
        ledger.checkBudget(provider.id, estimate);
      } catch (e) {
        if (e instanceof LlmUnavailableError) {
          skippedBudget = true;
          continue;
        }
        throw e;
      }
      if (!breaker.tryAcquire()) {
        skippedCircuit = true;
        continue;
      }
      try {
        // With another provider still usable, a rate limit hands over to it at once rather than
        // holding the user while this one's per-minute window resets.
        const canHandOver = chain
          .slice(index + 1)
          .some((p) => this.breakers.get(p.id)?.state() !== 'open' && ledger.hasBudget(p.id));
        const result = await this.callProvider(provider, req, canHandOver ? 0 : undefined);
        breaker.onSuccess();
        return result;
      } catch (e) {
        // A rate limit is the free tier working as designed, not a dead provider: it must not
        // open the circuit and lock AI out for minutes after it has already lifted.
        if (isRateLimited(e)) breaker.release();
        else breaker.onFailure();
        failures.push({ provider: provider.id, message: (e as Error).message });
        this.deps.logger?.warn(`LLM provider ${provider.id} failed: ${(e as Error).message}`);
      }
    }
    if (failures.length > 0) {
      throw new LlmProviderError(
        `All AI providers failed: ${failures.map((f) => `${f.provider}: ${f.message}`).join('; ')}`,
        failures,
      );
    }
    if (skippedBudget)
      throw new LlmUnavailableError('The daily AI budget has been used.', 'budget');
    if (skippedCircuit) throw new LlmUnavailableError(CIRCUIT_REASON, 'circuit_open');
    throw new LlmUnavailableError('No AI provider is available.', 'not_configured');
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

  private transportFor(provider: ProviderConfig): LlmTransport {
    let t = this.transports.get(provider.id);
    if (!t) {
      t = this.factory(provider, this.deps.config);
      this.transports.set(provider.id, t);
    }
    return t;
  }

  private async callProvider(
    provider: ProviderConfig,
    req: CompleteRequest,
    rateLimitWaitMaxMs?: number,
  ): Promise<LlmResult> {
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
    const transport = this.transportFor(provider);
    const fixed = new Set<string>();
    const { value, attempts } = await withRetry(() => transport.complete({ ...request }), {
      maxRetries: this.deps.config.maxRetries,
      sleep: this.sleep,
      ...(rateLimitWaitMaxMs !== undefined ? { rateLimitWaitMaxMs } : {}),
      adapt: (err) => adaptRequest(err, request, fixed),
    });
    this.meter(provider.id, req, model, request, value);
    return { ...value, provider: provider.id, requestedModel: model, attempts };
  }

  /** Records usage; when the provider reports none, a character estimate keeps the budget conservative. */
  private meter(
    provider: ProviderId,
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
    const cost = estimateCost(model, usage, undefined, (m) =>
      this.deps.logger?.warn(
        `LLM model "${m}" is not in the price table; cost recorded as 0 (priced: false).`,
      ),
    );
    this.deps.ledger.record({
      kind: req.kind,
      provider,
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
