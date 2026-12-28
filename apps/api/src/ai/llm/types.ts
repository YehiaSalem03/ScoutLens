/**
 * Vocabulary shared by the LLM layer.
 *
 * Design position: callers see these types, never the `openai` SDK's. That keeps the SDK
 * importable from exactly one file (llm-client.ts, enforced by ESLint) and lets every test
 * swap the network for a plain object implementing `LlmTransport`.
 */

/** What an LLM call is for; the ledger's `kind` column, so spend answers "what is expensive here". */
export type LlmKind =
  'narration' | 'ask_why' | 'chat' | 'chat_tools' | 'investigation' | 'search_intent' | 'eval';

/**
 * lookup = tool-calling data gathering (light model); write = the written answer (strong model);
 * narrate = short structured prose on cards.
 */
export type LlmRole = 'lookup' | 'write' | 'narrate';

export type ProviderId = 'groq' | 'gemini';

/** One entry of a role's model list, written `provider:model` in the env. */
export interface ModelRef {
  provider: ProviderId;
  model: string;
}

export const modelKey = (ref: ModelRef): string => `${ref.provider}:${ref.model}`;

/** A lane is one key with one model; limits, rests, pacing and breakers are all per lane. */
export const laneId = (slot: string, model: string): string => `${slot}|${model}`;

/** What one lane may use. */
export interface LaneLimit {
  /** null = not paced locally. */
  perMinute: number | null;
  perDay: number;
  /** null = no token gate (Google meters requests, not tokens per day). */
  tokensPerDay: number | null;
  /** Share of the daily limits at which calls stop: 1 on a free lane, less on a billed one. */
  stopFraction: number;
}

/** "gemini#2" -> "gemini"; a plain provider id maps to itself. A slot is a non-secret id for one API key. */
export function providerOfSlot(slot: string): ProviderId {
  return slot.split('#')[0] as ProviderId;
}

export interface LlmToolCall {
  id: string;
  name: string;
  /** Raw JSON string exactly as the model wrote it; the tool layer zod-validates it. */
  arguments: string;
  /** Gemini's thought signature for this call; Gemini 3 refuses tool history without one. */
  signature?: string;
  /** The model that made the signature; no other model accepts it. */
  model?: string;
}

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; toolCalls?: LlmToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface LlmToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
}

/** The provider-neutral request the transport receives (already adapted to the model's parameter shape). */
export interface TransportRequest {
  model: string;
  messages: LlmMessage[];
  tools?: LlmToolSpec[];
  /** `json_schema` = strict structured output, `json_object` = JSON mode, undefined = free text. */
  responseFormat?:
    | { type: 'json_schema'; name: string; schema: Record<string, unknown> }
    | { type: 'json_object' };
  /** Output cap, sent under whichever parameter name the model accepts. */
  maxOutputTokens: number;
  tokenParam: 'max_tokens' | 'max_completion_tokens';
  /** Omitted for models that reject it. */
  reasoningEffort?: 'none' | 'minimal' | 'low' | 'medium' | 'high';
  /** Keeps the thinking out of the reply, for a provider that writes it there by default. */
  reasoningFormat?: 'hidden';
  temperature?: number;
  timeoutMs: number;
}

export interface TransportResponse {
  content: string | null;
  toolCalls: LlmToolCall[];
  usage: LlmUsage | null;
  finishReason: string | null;
  /** Model id the provider reports, which may be a dated snapshot of the one requested. */
  model: string;
}

export interface LlmTransport {
  complete(request: TransportRequest): Promise<TransportResponse>;
}

export interface LlmResult extends TransportResponse {
  provider: ProviderId;
  /** The key slot that answered ("gemini#2"), never the key. */
  slot: string;
  /** Requested model (the price table resolves its aliases). */
  requestedModel: string;
  attempts: number;
}

/** Base class: every failure the AI layer degrades on. `reason` is safe to show a user. */
export class LlmError extends Error {
  constructor(
    message: string,
    public readonly reason: string = message,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** What a visitor reads once any daily limit (requests, tokens or USD) is reached. */
export const BUDGET_REASON =
  'The AI has used its budget for today. It is back tomorrow. Every figure and chart still works.';

/** AI is off, unconfigured, over budget or paused: nothing was sent to a provider. */
export class LlmUnavailableError extends LlmError {
  constructor(
    reason: string,
    public readonly code:
      'disabled' | 'not_configured' | 'budget' | 'circuit_open' | 'rate_limited',
    /** Detail for logs when the reason shown to a user says less. */
    message: string = reason,
  ) {
    super(message, reason);
  }
}

/** The provider answered but the content was not usable JSON for the schema (caller may repair). */
export class LlmOutputError extends LlmError {
  constructor(
    message: string,
    public readonly raw: string,
  ) {
    super(message, 'The model returned an answer that could not be read.');
  }
}

/** Every provider in the chain failed. */
export class LlmProviderError extends LlmError {
  constructor(
    message: string,
    public readonly causes: Array<{ provider: ProviderId; message: string }>,
  ) {
    super(message, 'The AI provider is not responding.');
  }
}
