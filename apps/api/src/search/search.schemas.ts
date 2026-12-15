import { METRICS_CATALOG, POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** Largest page a client may request (PLAN.md section 7). */
export const MAX_PAGE_SIZE = 50;

const metricIds = METRICS_CATALOG.map((m) => m.id);

/** `name`, `minutes`, `matches`, `age`, or a metric id (sorts by that metric's value, see `basis`). */
export const SORT_KEYS = ['name', 'minutes', 'matches', 'age', ...metricIds] as [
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
    sort: z.enum(SORT_KEYS).default('minutes'),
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
