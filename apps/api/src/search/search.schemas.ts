import { METRICS_CATALOG, POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { MAX_CRITERIA, parseCriteria } from './search.criteria';

/** Largest page a client may request (PLAN.md section 7). */
export const MAX_PAGE_SIZE = 50;

const metricIds = METRICS_CATALOG.map((m) => m.id);

/**
 * `name`, `minutes`, `matches`, `age`, `score` (the weighted percentile score, needs `weights`), or a
 * metric id (sorts by that metric's value, see `basis`).
 */
export const SORT_KEYS = ['name', 'minutes', 'matches', 'age', 'score', ...metricIds] as [
  string,
  ...string[],
];

export const playerSearchQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .max(80)
      .optional()
      .describe('Name or nickname fragment; accent- and case-insensitive.'),
    comp: z.string().min(1).max(40).optional().describe('Competition-season id, e.g. `2/27`.'),
    pos: z.enum(POSITION_GROUPS).optional(),
    ageMin: z.coerce.number().min(10).max(60).optional(),
    ageMax: z.coerce.number().min(10).max(60).optional(),
    minMinutes: z.coerce.number().min(0).max(10_000).default(0),
    midfield: z
      .enum(['six', 'eight'])
      .optional()
      .describe(
        'Rated midfielders only: `six` for holding midfielders, `eight` for box-to-box players and playmakers. A player between roles matches both.',
      ),
    role: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .optional()
      .describe('A role label from `/roles`, matched exactly.'),
    weights: z
      .string()
      .max(400)
      .optional()
      .describe(
        `Metrics to score on, as \`metric_id:weight\` pairs, e.g. \`progressive_passes:3,pass_completion_pct:2\`. At most ${MAX_CRITERIA} metrics, weights 1 to 3. Needs \`pos\`.`,
      ),
    min: z
      .string()
      .max(400)
      .optional()
      .describe(
        `Percentile floors, as \`metric_id:percentile\` pairs, e.g. \`progressive_carries:60\`. At most ${MAX_CRITERIA} metrics, percentiles 0 to 99. Needs \`pos\`.`,
      ),
    sort: z
      .enum(SORT_KEYS)
      .optional()
      .describe('Defaults to `score` when `weights` is given, otherwise `minutes`.'),
    basis: z
      .enum(['total', 'per90'])
      .default('total')
      .describe(
        'For a metric sort: order by the season total or by the per-90 value, across positions.',
      ),
    dir: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
  })
  .refine((v) => v.ageMin === undefined || v.ageMax === undefined || v.ageMin <= v.ageMax, {
    message: 'ageMin must not exceed ageMax',
    path: ['ageMin'],
  })
  .superRefine((v, ctx) => {
    for (const p of parseCriteria(v).problems)
      ctx.addIssue({ code: 'custom', message: p.message, path: [p.path] });
  });
export type PlayerSearchQuery = z.infer<typeof playerSearchQuerySchema>;
export class PlayerSearchQueryDto extends createZodDto(playerSearchQuerySchema) {}

export const keyMetricSchema = z.object({
  metric_id: z.string(),
  label: z.string(),
  unit: z.string(),
  kind: z.enum(['per90', 'rate']),
  polarity: z.enum(['higher_better', 'lower_better', 'neutral']),
  total: z.number().nullable(),
  per90: z
    .number()
    .nullable()
    .describe('NULL for rate metrics: their value is `total` (a percentage).'),
  percentile: z
    .number()
    .nullable()
    .describe(
      '0-100 within the position group, direction-adjusted (high = good). NULL when the pool is too small.',
    ),
});

export const matchedMetricSchema = z.object({
  metric_id: z.string(),
  label: z.string(),
  percentile: z
    .number()
    .describe('0-100 within the position group, direction-adjusted (high = good).'),
  weight: z.number().int().nullable().describe('The weight asked for; null for a threshold only.'),
  min: z
    .number()
    .int()
    .nullable()
    .describe('The percentile floor asked for; null for a weight only.'),
});

export const playerSearchRowSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  comp_season: z.string(),
  team_id: z.number().int().nullable(),
  team_name: z
    .string()
    .nullable()
    .describe('The team the player spent most minutes with in this competition-season.'),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  role_label: z.string().nullable(),
  minutes: z.number(),
  matches: z.number().int(),
  age: z
    .number()
    .nullable()
    .describe('Age at the start of the competition-season; NULL when unknown (enrichment).'),
  key_metrics: z
    .array(keyMetricSchema)
    .describe("The key metrics of the player's position group, in catalog order."),
  score: z
    .number()
    .nullable()
    .describe(
      'Weighted mean of the percentiles of the `weights` metrics, 0-100; null when no weights were given.',
    ),
  matched: z
    .array(matchedMetricSchema)
    .describe('The percentile of each `weights` and `min` metric for this player.'),
  sort_metric: keyMetricSchema
    .optional()
    .describe(
      'Present whenever the list is sorted by a metric (even a key metric), so the sorted value is always visible; the web de-duplicates it.',
    ),
});

export const playerSearchPageSchema = z.object({
  items: z.array(playerSearchRowSchema),
  page: z.number().int(),
  page_size: z.number().int(),
  total: z.number().int(),
  sort: z.string(),
  dir: z.enum(['asc', 'desc']),
  excluded_low_minutes: z
    .number()
    .int()
    .describe(
      'Players who match the other filters but have no percentile on a `weights` or `min` metric (too few minutes or attempts); 0 when neither is given.',
    ),
  age_unknown_excluded: z
    .number()
    .int()
    .nullable()
    .describe(
      'Players left out only because their age is unknown; null when no age filter is applied.',
    ),
});
export type PlayerSearchPage = z.infer<typeof playerSearchPageSchema>;
export class PlayerSearchPageDto extends createZodDto(playerSearchPageSchema) {}
