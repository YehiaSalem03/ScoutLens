import { ARCHETYPES, METRICS_CATALOG, POSITION_GROUPS, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** Longest description accepted: one short sentence, not an essay (the route is a cheap lookup). */
export const MAX_TEXT_CHARS = 200;

export const searchIntentRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1)
    .max(MAX_TEXT_CHARS)
    .describe('A short description of the player to find, e.g. "young ball-playing centre-back".'),
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe('Competition-season id the search is for; part of the cache key.'),
});
export class SearchIntentRequestDto extends createZodDto(searchIntentRequestSchema) {}

const weightEntry = z.object({
  metric_id: z.string(),
  weight: z.number().int().describe('1 (nice to have) to 3 (defines the profile).'),
});
const minEntry = z.object({
  metric_id: z.string(),
  min: z.number().int().describe('A percentile floor, 0 to 99.'),
});

/** The filters Home can apply; a null or empty field means "not mentioned". Every number is grounded. */
export const searchIntentFiltersSchema = z.object({
  pos: z.enum(POSITION_GROUPS).nullable(),
  ageMin: z.number().nullable(),
  ageMax: z.number().nullable(),
  minMinutes: z.number().int().nullable(),
  archetype: z.string().nullable().describe('The archetype preset id the weights started from.'),
  weights: z.array(weightEntry),
  min: z.array(minEntry),
});
export type SearchIntentFilters = z.infer<typeof searchIntentFiltersSchema>;

export const searchIntentResponseSchema = z.object({
  filters: searchIntentFiltersSchema,
  notes: z.array(z.string()).describe('What was dropped or defaulted, in plain words.'),
  unsupported: z
    .array(z.string())
    .describe('Words in the description that the data cannot answer.'),
  source: z.enum(['model', 'rules']).describe('`rules` when the matcher answered without a model.'),
  available: z.boolean().describe('Whether the AI could be used for this request.'),
  reason: z
    .string()
    .nullable()
    .describe('Why the AI was not used, when `source` is `rules` for that reason.'),
  refusal: z
    .string()
    .nullable()
    .describe('A fixed reply when the description asks for something the data cannot hold.'),
});
export type SearchIntentResponse = z.infer<typeof searchIntentResponseSchema>;
export class SearchIntentResponseDto extends createZodDto(searchIntentResponseSchema) {}

const METRIC_IDS = METRICS_CATALOG.filter((m) => m.polarity !== 'neutral').map((m) => m.id) as [
  string,
  ...string[],
];
const ARCHETYPE_IDS = ARCHETYPES.map((a) => a.id) as [string, ...string[]];

/**
 * What the model must return. Every field is required and nullable (not optional) because a
 * provider's strict structured output rejects optional properties. Ids are enums built from the
 * catalog and the presets, so the provider can only name a metric or preset that exists.
 */
export const modelIntentSchema = z.object({
  pos: z.enum(POSITION_GROUPS).nullable(),
  ageMin: z.number().int().min(10).max(60).nullable(),
  ageMax: z.number().int().min(10).max(60).nullable(),
  minMinutes: z.number().int().min(0).max(10_000).nullable(),
  archetype: z.enum(ARCHETYPE_IDS).nullable(),
  weights: z
    .array(
      z.object({
        metric_id: z.enum(METRIC_IDS),
        weight: z.number().int().min(1).max(3),
      }),
    )
    .max(6),
  min: z
    .array(
      z.object({
        metric_id: z.enum(METRIC_IDS),
        min: z.number().int().min(0).max(99),
      }),
    )
    .max(6),
  unsupported: z.array(z.string().max(80)).max(8),
});
export type ModelIntent = z.infer<typeof modelIntentSchema>;

export const SEARCH_INTENT_MAX_OUTPUT_TOKENS = TUNABLES.ai.searchIntentMaxOutputTokens.value;
