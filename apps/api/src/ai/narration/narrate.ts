/**
 * The grounded generation pipeline shared by narration and Ask-why.
 *
 * Design position (PLAN section 10): fact registry -> strict JSON -> validator -> one repair ->
 * render -> Corpus second gate -> deterministic fallback. Every exit that is not a clean AI answer
 * is a deterministic text with the reason recorded, never an error: degradation is the normal
 * path (non-negotiable 2), so this function does not throw for provider trouble, bad output or a
 * rejected figure. The only thing it never does is return model text that failed a gate.
 *
 * The Corpus gate's evidence is the card payload the model was shown, not the registry (see
 * grounding/render.ts): a display that disagrees with its source is exactly what it must catch.
 */
import { TUNABLES, placeholderIds } from '@scoutlens/shared';
import { z } from 'zod';
import { Corpus } from '../grounding/corpus';
import type { FactRegistry } from '../grounding/facts';
import { UnknownFactError, renderGrounded } from '../grounding/render';
import { validate, type KnownName } from '../grounding/validator';
import { LlmError, LlmOutputError, LlmUnavailableError, type LlmMessage } from '../llm/types';
import type { LlmClient } from '../llm/llm-client';
import type { FactLine } from './card-facts';
import { repairMessage, systemPrompt, userMessage, type Feature, type PromptData } from './prompt';

export type NarrationLlm = Pick<LlmClient, 'availability' | 'completeJson'>;

/** Why a deterministic text was served instead of a model's. */
export type FallbackCause =
  | 'unavailable'
  | 'provider'
  | 'output'
  | 'validation'
  | 'grounding'
  /** The card type has no figures worth narrating (pitch geometry, empty card). */
  | 'not_applicable';

export interface PublicFact {
  id: string;
  kind: string;
  display: string;
  /** The card the figure was read from; the UI links the placeholder to it. */
  card_ref: string | null;
  field: string;
}

export interface NarrationOutcome {
  source: 'ai' | 'deterministic';
  /** Display text: placeholders already substituted. */
  text: string;
  /** Text with `{fN}` placeholders intact (AI only); equals `text` for deterministic output. */
  template: string;
  /** Facts cited by `template`, so the UI can render each as a hoverable evidence link. */
  facts: PublicFact[];
  available: boolean;
  /** User-safe reason AI text is absent; null when the model's text is served. */
  reason: string | null;
  fallback_cause: FallbackCause | null;
  /** Model calls made (0 when none went out). */
  attempts: number;
}

export interface NarrateInput {
  feature: Feature;
  llm: NarrationLlm;
  registry: FactRegistry;
  promptData: PromptData;
  /** Everything the model was shown, as raw payloads; the Corpus gate's evidence. */
  evidence: unknown[];
  names: readonly KnownName[];
  /** Deterministic text for this feature, already rendered (no placeholders). */
  fallbackText: string;
  /** Sentences cap override; ask-why answers are allowed one more than a card commentary. */
  maxSentences?: number;
  maxChars?: number;
}

const ReplySchema = z.object({ text: z.string().min(1) });

function publicFacts(template: string, registry: FactRegistry): PublicFact[] {
  const seen = new Set<string>();
  const out: PublicFact[] = [];
  for (const id of placeholderIds(template)) {
    if (seen.has(id)) continue;
    seen.add(id);
    const fact = registry.get(id);
    if (!fact) continue;
    out.push({
      id,
      kind: fact.kind,
      display: fact.display,
      card_ref: fact.evidence.cardRef ?? null,
      field: fact.evidence.field,
    });
  }
  return out;
}

/** One sentence of a narration and the facts it cites. */
export interface NarratedSentence {
  text: string;
  fact_ids: string[];
}

/** Same boundary the validator counts sentences by (grounding/validator.ts `splitSentences`). */
export function sentencesOf(text: string): NarratedSentence[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => ({ text: s, fact_ids: [...new Set(placeholderIds(s))] }));
}

export interface ConsideredFact {
  id: string;
  label: string;
  display: string;
}

/** The "Sources considered" list: cited figures first, then the rest in card order, capped. */
export function consideredOf(
  lines: readonly FactLine[],
  citedIds: ReadonlySet<string>,
  subjectId: string,
): ConsideredFact[] {
  const pool = lines.filter((l) => l.id !== subjectId);
  const ordered = [
    ...pool.filter((l) => citedIds.has(l.id)),
    ...pool.filter((l) => !citedIds.has(l.id)),
  ];
  return ordered
    .slice(0, TUNABLES.narration.maxConsidered.value)
    .map((l) => ({ id: l.id, label: l.label, display: l.display }));
}

export interface Confidence {
  confidence: 'ok' | 'low_sample' | 'not_rated';
  confidence_reason: string;
}

/**
 * How far to trust the text's figures, from the registry's own flags, never from the model.
 * Judged on the cited figures when there are any, otherwise on everything the card offered.
 */
export function confidenceOf(
  lines: readonly FactLine[],
  citedIds: ReadonlySet<string>,
  subjectId: string,
): Confidence {
  const pool = lines.filter((l) => l.id !== subjectId);
  const cited = pool.filter((l) => citedIds.has(l.id));
  const scope = cited.length > 0 ? cited : pool;
  if (scope.some((l) => l.low_sample)) {
    return {
      confidence: 'low_sample',
      confidence_reason: 'At least one figure rests on too few minutes to be a reliable read.',
    };
  }
  if (!scope.some((l) => l.band)) {
    return {
      confidence: 'not_rated',
      confidence_reason: 'These figures are not rated against other players in the same position.',
    };
  }
  return {
    confidence: 'ok',
    confidence_reason: 'Rated against the position group on enough minutes.',
  };
}

function deterministic(
  input: NarrateInput,
  cause: FallbackCause,
  reason: string,
  attempts: number,
  available: boolean,
): NarrationOutcome {
  return {
    source: 'deterministic',
    text: input.fallbackText,
    template: input.fallbackText,
    facts: [],
    available,
    reason,
    fallback_cause: cause,
    attempts,
  };
}

export async function narrate(input: NarrateInput): Promise<NarrationOutcome> {
  const { llm, registry } = input;
  const availability = llm.availability();
  if (!availability.available) {
    return deterministic(
      input,
      'unavailable',
      availability.reason ?? 'AI is not available.',
      0,
      false,
    );
  }

  const messages: LlmMessage[] = [
    { role: 'system', content: systemPrompt(input.feature) },
    { role: 'user', content: userMessage(input.promptData) },
  ];
  const evidence = Corpus.of(...input.evidence);
  const maxOutputTokens = TUNABLES.ai.narrationMaxOutputTokens.value;
  let attempts = 0;

  // Attempt 0 is the draft, attempt 1 the single repair (PLAN section 10).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let text: string;
    let raw: string;
    try {
      attempts += 1;
      const { data, result } = await llm.completeJson({
        kind: input.feature === 'ask_why' ? 'ask_why' : 'narration',
        role: 'narrate',
        messages,
        name: 'commentary',
        schema: ReplySchema,
        maxOutputTokens,
      });
      text = data.text.trim();
      raw = result.content ?? text;
    } catch (e) {
      if (e instanceof LlmOutputError && attempt === 0) {
        // Unreadable JSON is repaired like a rule violation: one retry with what went wrong.
        messages.push({ role: 'assistant', content: e.raw.slice(0, 2_000) });
        messages.push({
          role: 'user',
          content:
            'Your reply was not valid JSON of the form {"text": "..."}. Reply with JSON only.',
        });
        continue;
      }
      if (e instanceof LlmOutputError) {
        return deterministic(
          input,
          'output',
          'The AI answer could not be read, so the computed text is shown.',
          attempts,
          true,
        );
      }
      if (e instanceof LlmUnavailableError) {
        return deterministic(input, 'unavailable', e.reason, attempts - 1, false);
      }
      if (e instanceof LlmError) {
        return deterministic(input, 'provider', e.reason, attempts, false);
      }
      throw e;
    }

    const verdict = validate(text, {
      registry,
      names: input.names,
      wordRules: true,
      ...(input.maxChars !== undefined ? { maxChars: input.maxChars } : {}),
      ...(input.maxSentences !== undefined ? { maxSentences: input.maxSentences } : {}),
    });
    if (!verdict.ok) {
      if (attempt === 0) {
        messages.push({ role: 'assistant', content: raw.slice(0, 2_000) });
        messages.push({ role: 'user', content: repairMessage(verdict.violations) });
        continue;
      }
      break;
    }

    try {
      const rendered = renderGrounded(text, registry, evidence);
      if (!rendered.ok) {
        return deterministic(
          input,
          'grounding',
          'The AI text cited a figure the card does not support, so the computed text is shown.',
          attempts,
          true,
        );
      }
      return {
        source: 'ai',
        text: rendered.text,
        template: text,
        facts: publicFacts(text, registry),
        available: true,
        reason: null,
        fallback_cause: null,
        attempts,
      };
    } catch (e) {
      if (e instanceof UnknownFactError) break; // validator rule 3 should have caught it; fall back rather than serve it
      throw e;
    }
  }

  return deterministic(
    input,
    'validation',
    'The AI text broke the grounding rules, so the computed text is shown.',
    attempts,
    true,
  );
}
