/**
 * Cassettes: recorded model replies keyed by a hash of the request.
 *
 * Design position: CI must exercise the real loop, tools, validator and renderer without a
 * network call or a key, so the only thing replaced is the model. A reply is looked up by the
 * hash of everything the model was shown (system brief, messages, tool names), which means any
 * change to the brief, a tool schema or a tool result changes the hash and the cassette goes
 * stale LOUDLY (`CassetteMiss`) instead of silently replaying an answer to a different question.
 * Re-record with `pnpm --filter evals run --record` (offline policy) or in the live workflow.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LlmResult } from '../../apps/api/src/ai/llm/types';
import { cassetteSchema, type Cassette, type CassetteReply } from './types';

export interface ModelRequest {
  kind: string;
  role?: string;
  messages: ReadonlyArray<{
    role: string;
    content: string | null;
    toolCallId?: string;
    toolCalls?: ReadonlyArray<{ id: string; name: string; arguments: string }>;
  }>;
  tools?: ReadonlyArray<{ name: string }>;
  maxOutputTokens?: number;
}

export type EvalLlm = {
  availability(): { available: boolean; reason: string | null; code: string };
  complete(req: ModelRequest): Promise<LlmResult>;
};

export class CassetteMiss extends Error {
  constructor(
    public readonly questionId: string,
    public readonly hash: string,
  ) {
    super(
      `No recorded reply for ${questionId} (request ${hash.slice(0, 12)}). The brief, a tool or its data changed: re-record the cassettes.`,
    );
    this.name = 'CassetteMiss';
  }
}

/** Stable hash of what the model saw. Tool-call ids are part of the history, so they are hashed too. */
export function requestHash(req: ModelRequest): string {
  const canonical = JSON.stringify({
    kind: req.kind,
    role: req.role ?? null,
    messages: req.messages.map((m) => [
      m.role,
      m.content,
      m.toolCallId ?? null,
      (m.toolCalls ?? []).map((c) => [c.id, c.name, c.arguments]),
    ]),
    tools: (req.tools ?? []).map((t) => t.name),
    maxOutputTokens: req.maxOutputTokens ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function toResult(reply: CassetteReply): LlmResult {
  return {
    content: reply.content,
    toolCalls: reply.toolCalls,
    usage: null,
    finishReason: reply.toolCalls.length > 0 ? 'tool_calls' : 'stop',
    model: 'cassette',
    provider: 'groq',
    requestedModel: 'cassette',
    attempts: 1,
  } as unknown as LlmResult;
}

export function cassettePath(dir: string, id: string): string {
  return join(dir, `${id}.json`);
}

export function loadCassette(dir: string, id: string): Cassette | null {
  const file = cassettePath(dir, id);
  return existsSync(file) ? cassetteSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) : null;
}

export function saveCassette(dir: string, cassette: Cassette): void {
  const file = cassettePath(dir, cassette.id);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(cassette, null, 2)}\n`, 'utf8');
}

/** Replays a cassette; a request it has no reply for throws `CassetteMiss`. */
export function replayLlm(cassette: Cassette | null, questionId: string): EvalLlm {
  return {
    availability: () => ({ available: true, reason: null, code: 'ok' }),
    async complete(req) {
      const hash = requestHash(req);
      const reply = cassette?.entries[hash];
      if (!reply) throw new CassetteMiss(questionId, hash);
      return toResult(reply);
    },
  };
}

/** Wraps any model and writes what it said, so a live run can refresh the cassettes. */
export function recordingLlm(inner: EvalLlm, cassette: Cassette): EvalLlm {
  return {
    availability: () => inner.availability(),
    async complete(req) {
      const result = await inner.complete(req);
      cassette.entries[requestHash(req)] = {
        content: result.content,
        toolCalls: result.toolCalls.map((c) => ({
          id: c.id,
          name: c.name,
          arguments: c.arguments,
        })),
      };
      return result;
    },
  };
}
