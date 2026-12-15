import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { TUNABLES } from '@scoutlens/shared';
import { screenQuestion } from '../agent/brief';
import { LlmClient } from '../llm/llm-client';
import { LlmError, LlmOutputError, LlmUnavailableError } from '../llm/types';
import { sanitiseUserText } from '../narration/prompt';
import { emptyFilters, groundIntent } from './grounding';
import { PROMPT_VERSION, buildMessages, catalogHash } from './prompt';
import { matchRules } from './rules';
import {
  modelIntentSchema,
  type SearchIntentRequestDto,
  type SearchIntentResponse,
} from './search-intent.schemas';

/** The slice of the LLM client this service uses, so a test can pass a plain object. */
export type IntentLlm = Pick<LlmClient, 'availability' | 'completeJson'>;

/** Longest "not in this data" phrase kept from the model, and how many. */
const MAX_UNSUPPORTED = 6;
const MAX_UNSUPPORTED_CHARS = 60;

/**
 * Turns a typed description into filters.
 *
 * Design position: refuse early (no model call), then one cheap structured call, then ground every
 * number. Any failure of the AI (off, over quota, unreadable) falls back to the rules matcher and
 * says so, so the box always does something useful and never claims the AI read it when it did not.
 * Answers are cached on the text, the competition, the prompt version and the catalog hash.
 */
@Injectable()
export class SearchIntentService {
  private readonly cache = new Map<string, SearchIntentResponse>();

  constructor(@Inject(LlmClient) private readonly llm: IntentLlm) {}

  async resolve(req: SearchIntentRequestDto): Promise<SearchIntentResponse> {
    const text = sanitiseUserText(req.text);
    const availability = this.llm.availability();

    const refusal = screenQuestion(text);
    if (refusal) {
      return {
        filters: emptyFilters(),
        notes: [],
        unsupported: [],
        source: 'rules',
        available: availability.available,
        reason: null,
        refusal: refusal.reply,
      };
    }

    if (!availability.available) return this.fromRules(text, false, availability.reason);

    const key = createHash('sha256')
      .update(
        JSON.stringify([
          text.toLowerCase().replace(/\s+/g, ' '),
          req.comp ?? null,
          PROMPT_VERSION,
          catalogHash(),
        ]),
      )
      .digest('hex');
    const hit = this.cache.get(key);
    if (hit) {
      // Re-insert so the least recently used entry is the one evicted.
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit;
    }

    try {
      const { data } = await this.llm.completeJson({
        kind: 'search_intent',
        role: 'narrate',
        messages: buildMessages(text),
        name: 'search_intent',
        schema: modelIntentSchema,
        maxOutputTokens: TUNABLES.ai.searchIntentMaxOutputTokens.value,
      });
      const grounded = groundIntent(data, text);
      const answer: SearchIntentResponse = {
        filters: grounded.filters,
        notes: grounded.notes,
        unsupported: cleanUnsupported(data.unsupported),
        source: 'model',
        available: true,
        reason: null,
        refusal: null,
      };
      this.remember(key, answer);
      return answer;
    } catch (e) {
      if (e instanceof LlmOutputError)
        return this.fromRules(text, true, 'The AI answer could not be read.');
      if (e instanceof LlmUnavailableError) return this.fromRules(text, false, e.reason);
      if (e instanceof LlmError) return this.fromRules(text, false, e.reason);
      throw e;
    }
  }

  private fromRules(text: string, available: boolean, reason: string | null): SearchIntentResponse {
    const r = matchRules(text);
    return {
      filters: r.filters,
      notes: r.notes,
      unsupported: r.unsupported,
      source: 'rules',
      available,
      reason,
      refusal: null,
    };
  }

  private remember(key: string, answer: SearchIntentResponse): void {
    this.cache.set(key, answer);
    while (this.cache.size > TUNABLES.ai.searchIntentCacheEntries.value) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }
}

function cleanUnsupported(words: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const w of words) {
    const t = sanitiseUserText(w).slice(0, MAX_UNSUPPORTED_CHARS).trim();
    if (t !== '') seen.add(t);
  }
  return [...seen].slice(0, MAX_UNSUPPORTED);
}
