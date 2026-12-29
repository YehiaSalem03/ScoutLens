import { POSITION_GROUPS, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const similarParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class SimilarParamsDto extends createZodDto(similarParamsSchema) {}

export const similarQuerySchema = z.object({
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe('Competition-season of the player; defaults to the one with most minutes.'),
  maxAge: z.coerce
    .number()
    .min(10)
    .max(60)
    .optional()
    .describe(
      'Neighbours must be at most this old at the start of their season. Unknown ages are excluded when set.',
    ),
  otherCompsOnly: z
    .enum(['true', 'false'])
    .optional()
    .describe(
      'Only neighbours from other competition-seasons. Needs two or more loaded; the response says whether it applied.',
    ),
  maxMinutes: z.coerce
    .number()
    .min(1)
    .max(10_000)
    .optional()
    .describe(
      'Neighbours must have played at most this many minutes in their season (find under-used players).',
    ),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(TUNABLES.similarity.maxLimit.value)
    .default(TUNABLES.similarity.defaultLimit.value),
});
export type SimilarQuery = z.infer<typeof similarQuerySchema>;
export class SimilarQueryDto extends createZodDto(similarQuerySchema) {}

const dimensionSchema = z.object({
  metric_id: z.string(),
  label: z.string(),
  z_target: z.number().describe('z-score of the player the request is about.'),
  z_other: z.number().describe('z-score of the neighbour.'),
  pct_target: z
    .number()
    .optional()
    .describe('Speed on the ball only: the percentile of the player the request is about.'),
  pct_other: z
    .number()
    .optional()
    .describe('Speed on the ball only: the percentile of the neighbour.'),
});

/** A percentile and what it rests on. A speed itself is never sent. */
const speedSchema = z
  .object({
    percentile: z.number().describe('Within the position group and competition-season, 0 to 100.'),
    runs: z.number().int().describe('Runs with the ball the figure rests on.'),
    pool_size: z.number().int().describe('Players it is ranked among.'),
  })
  .nullable()
  .optional()
  .describe('Speed on the ball; null for a goalkeeper or a player with too few runs.');

export const similarRowSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  comp_season: z.string(),
  competition_name: z.string().nullable(),
  team_id: z.number().int().nullable(),
  team_name: z.string().nullable(),
  position_group: z.enum(POSITION_GROUPS),
  role_id: z.number().int().nullable(),
  role_label: z.string().nullable(),
  age_at_start: z.number().nullable(),
  minutes: z.number(),
  score: z
    .number()
    .describe('Cosine similarity of the profiles (see `method` for which), -1 to 1.'),
  shared_strengths: z
    .array(dimensionSchema)
    .describe('Up to three metrics where both players are well above the position group.'),
  biggest_difference: dimensionSchema.extend({ higher: z.enum(['target', 'other']) }).nullable(),
  speed_on_ball: speedSchema,
});

const otherCompsSchema = z.object({
  requested: z.boolean(),
  available: z
    .boolean()
    .describe(
      'False when fewer than two competition-seasons have profiles for this position group.',
    ),
  applied: z.boolean(),
  reason: z.string().nullable().describe('Why the filter is unavailable, when it is.'),
});

export const similarResultSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  comp_season: z.string(),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  role_id: z.number().int().nullable(),
  role_label: z.string().nullable(),
  available: z
    .boolean()
    .describe('False when the player has no similarity profile; `reason` says why.'),
  reason: z.string().nullable(),
  method: z
    .enum(['noise_whitened_cosine', 'weighted_cosine'])
    .describe(
      'How the score is computed: the cosine of noise-whitened z vectors (the benchmarked default), with speed on the ball appended for outfield players where `speed_counted` is true, or the key-metric weighted cosine of z when the build carries no whitening.',
    ),
  dimensions: z
    .number()
    .int()
    .describe('Width of the compared profile, speed on the ball included.'),
  speed_on_ball: speedSchema,
  speed_counted: z.boolean().optional().describe('Whether speed on the ball is part of the score.'),
  pool_size: z.number().int().describe('Candidates compared after the filters.'),
  filters: z.object({
    max_age: z.number().nullable(),
    max_minutes: z.number().nullable(),
    limit: z.number().int(),
    other_comps_only: otherCompsSchema,
  }),
  results: z.array(similarRowSchema),
  caveats: z.array(z.string()),
});
export type SimilarResult = z.infer<typeof similarResultSchema>;
export class SimilarResultDto extends createZodDto(similarResultSchema) {}
