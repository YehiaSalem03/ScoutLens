import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { TUNABLES } from '@scoutlens/shared';

/** Which dashboard a card belongs to. Only these two have per-card narration (pitch cards are refused). */
const viewField = z.enum(['player', 'team']);

const cardRequest = {
  view: viewField.describe('`player` or `team`: which dashboard the card is on.'),
  id: z.number().int().positive().describe('Player or team id.'),
  comp: z.string().min(1).max(40).optional().describe('Competition-season id; same default as the dashboard.'),
  window: z.string().max(20).optional().describe('Match window preset the dashboard was fetched with.'),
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
    .describe('Optional follow-up question; capped at 500 characters and stripped of control characters.'),
});
export class WhyRequestDto extends createZodDto(whyRequestSchema) {}

const factSchema = z.object({
  id: z.string(),
  kind: z.string(),
  display: z.string(),
  card_ref: z.string().nullable().describe('Card the figure was read from.'),
  field: z.string().describe('Field within that card.'),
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
