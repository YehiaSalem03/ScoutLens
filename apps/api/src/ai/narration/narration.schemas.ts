import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { TUNABLES } from '@scoutlens/shared';
import { compareIdsSchema } from '../../compare/compare.schemas';

/** Which dashboard a card belongs to. Only these have per-card narration (pitch cards are refused). */
const viewField = z.enum(['player', 'team', 'compare']);

const cardRequest = {
  view: viewField.describe('`player`, `team` or `compare`: which dashboard the card is on.'),
  id: z
    .number()
    .int()
    .positive()
    .describe('Player or team id; for `compare`, the first id of `ids`.'),
  ids: compareIdsSchema
    .optional()
    .describe(
      "`compare` only: the compared players' ids, comma-separated, starting with `id`. Required for `compare`, ignored otherwise.",
    ),
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe('Competition-season id; same default as the dashboard.'),
  window: z
    .string()
    .max(20)
    .optional()
    .describe('Match window preset the dashboard was fetched with.'),
  card_id: z.string().min(1).max(60).describe('Card id from the dashboard, e.g. `form_trend`.'),
};

export const narrateRequestSchema = z.object(cardRequest);
export class NarrateRequestDto extends createZodDto(narrateRequestSchema) {}

export const whyRequestSchema = z.object({
  ...cardRequest,
  question: z
    .string()
    .max(TUNABLES.ai.userInputMaxChars.value)
    .optional()
    .describe(
      'Optional follow-up question; capped at 500 characters and stripped of control characters.',
    ),
});
export class WhyRequestDto extends createZodDto(whyRequestSchema) {}

const factSchema = z.object({
  id: z.string(),
  kind: z.string(),
  display: z.string(),
  card_ref: z.string().nullable().describe('Card the figure was read from.'),
  field: z.string().describe('Field within that card.'),
});

const sentenceSchema = z.object({
  text: z
    .string()
    .describe(
      'One sentence of `template`, placeholders intact (plain text when the answer is computed).',
    ),
  fact_ids: z
    .array(z.string())
    .describe('Ids of the facts this sentence cites, in order of first mention.'),
});

const consideredSchema = z.object({
  id: z.string(),
  label: z.string().describe('What the figure measures.'),
  display: z.string(),
});

export const narrationResultSchema = z.object({
  card_id: z.string(),
  /** `ai` text was written by a model around placeholders; `deterministic` was computed. */
  insight_source: z.enum(['deterministic', 'ai']),
  /** What the text is based on, for the badge tooltip. */
  insight_basis: z.string(),
  /** Display text with figures substituted. */
  text: z.string(),
  /** Text with `{fN}` placeholders intact; render each cited fact as an evidence link. */
  template: z.string(),
  facts: z.array(factSchema),
  /** The text split into sentences with the facts each one cites; present on computed fallbacks too. */
  sentences: z.array(sentenceSchema),
  /** Figures the card offered the model (cited ones first), capped; the "Sources considered" list. */
  considered: z.array(consideredSchema),
  /** `low_sample`: a cited figure rests on few minutes. `not_rated`: none is rated against peers. */
  confidence: z.enum(['ok', 'low_sample', 'not_rated']),
  confidence_reason: z.string(),
  /** Limits on the answer (Ask why), kept apart from the text. */
  caveats: z.array(z.string()),
  /** False when AI could not run (off, unconfigured, over budget, circuit open, provider failing). */
  available: z.boolean(),
  /** User-safe reason the model's text is absent; null when it is served. */
  reason: z.string().nullable(),
  /** True when AI text cites at least one evidence-pack cause (badge `AI · evidenced`). */
  evidenced: z.boolean(),
  cached: z.boolean(),
});
export class NarrationResultDto extends createZodDto(narrationResultSchema) {}
export type NarrationResult = z.infer<typeof narrationResultSchema>;
