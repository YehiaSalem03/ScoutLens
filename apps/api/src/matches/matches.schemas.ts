import { POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const matchParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class MatchParamsDto extends createZodDto(matchParamsSchema) {}

export const matchListQuerySchema = z.object({
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe('Competition-season id; defaults to the one with most matches.'),
  team: z.coerce.number().int().positive().optional().describe('Only matches this team played.'),
});
export class MatchListQueryDto extends createZodDto(matchListQuerySchema) {}

const teamRefSchema = z.object({ team_id: z.number().int(), name: z.string() });

export const matchSummarySchema = z.object({
  match_id: z.number().int(),
  comp_season: z.string(),
  match_date: z.string().describe('ISO date, YYYY-MM-DD.'),
  stage: z.string().nullable(),
  home: teamRefSchema,
  away: teamRefSchema,
  home_score: z.number().int().nullable(),
  away_score: z.number().int().nullable(),
});
export class MatchSummaryDto extends createZodDto(matchSummarySchema) {}

export const matchListSchema = z.array(matchSummarySchema);
export class MatchListDto extends createZodDto(matchListSchema) {}

const lineupPlayerSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  started: z.boolean(),
  minutes: z.number().nullable(),
  position_group: z.enum(POSITION_GROUPS).nullable(),
});

const subPlayerSchema = z.object({
  player_id: z.number().int(),
  name: z.string().nullable(),
  nickname: z.string().nullable(),
});

export const matchDetailSchema = matchSummarySchema.extend({
  competition_name: z.string().nullable(),
  season_name: z.string().nullable(),
  duration_ms: z
    .number()
    .describe(
      'Elapsed play time of the last played event (periods stacked); the replay clock runs to here.',
    ),
  lineups: z.object({ home: z.array(lineupPlayerSchema), away: z.array(lineupPlayerSchema) }),
  substitutions: z.array(
    z.object({
      team_id: z.number().int(),
      side: z.enum(['home', 'away']),
      minute: z.number().int(),
      t_ms: z.number(),
      player_off: subPlayerSchema,
      player_on: subPlayerSchema,
    }),
  ),
  replay_enabled: z
    .boolean()
    .describe('False when the deployment has switched the replay stream off (REPLAY_ENABLED).'),
});
export class MatchDetailDto extends createZodDto(matchDetailSchema) {}

export type MatchSummary = z.infer<typeof matchSummarySchema>;
export type MatchDetail = z.infer<typeof matchDetailSchema>;
