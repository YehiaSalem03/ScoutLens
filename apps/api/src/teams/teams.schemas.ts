import { DashboardSchema } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const compField = z
  .string()
  .min(1)
  .max(40)
  .optional()
  .describe(
    "Competition-season id; defaults to the one with most teams (leagues) or the team's fullest season.",
  );

export const teamParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class TeamParamsDto extends createZodDto(teamParamsSchema) {}

export const leagueQuerySchema = z.object({ comp: compField });
export class LeagueQueryDto extends createZodDto(leagueQuerySchema) {}

export const teamCompQuerySchema = z.object({ comp: compField });
export class TeamCompQueryDto extends createZodDto(teamCompQuerySchema) {}

export const teamDashboardQuerySchema = z.object({
  comp: compField,
  window: z
    .string()
    .max(20)
    .optional()
    .describe(
      '`last_5`, `last_10` or `season`. An unknown value falls back to `season`. Default `last_5`.',
    ),
});
export class TeamDashboardQueryDto extends createZodDto(teamDashboardQuerySchema) {}

/** League rank of a style metric; 1 = best end (see the 2d schema), NULL when the metric is NULL. */
const styleRanksSchema = z.object({
  xpts: z.number().int().nullable(),
  xg_for: z.number().int().nullable(),
  xg_against: z.number().int().nullable(),
  ppda: z.number().int().nullable(),
  field_tilt: z.number().int().nullable(),
  directness: z.number().int().nullable(),
  npxg_per_shot: z.number().int().nullable(),
  xt_for: z.number().int().nullable(),
});

export const leagueRowSchema = z.object({
  rank: z
    .number()
    .int()
    .describe('Table position by points, then goal difference, then goals for.'),
  team_id: z.number().int(),
  name: z.string(),
  matches: z.number().int(),
  pts: z.number().int(),
  xpts: z.number(),
  points_left: z
    .number()
    .describe('xPts - Pts: positive = points the chances were worth but the team did not win.'),
  gf: z.number().int(),
  ga: z.number().int(),
  gd: z.number().int(),
  xg_for: z.number(),
  xg_against: z.number(),
  xgd: z.number(),
  high_turnovers_per_match: z
    .number()
    .nullable()
    .describe(
      "Open-play possessions won within 40 m of the opponent's goal, per match; null with no matches.",
    ),
  style_ranks: styleRanksSchema,
});

export const leagueTableSchema = z.object({
  comp_season: z.string(),
  competition_name: z.string().nullable(),
  season_name: z.string().nullable(),
  teams: z.number().int().describe('Teams in the table; the denominator of every style rank.'),
  rows: z.array(leagueRowSchema),
  caveats: z
    .array(z.string())
    .describe('Limits on the figures, e.g. matches missing from the source data.'),
});
export type LeagueTable = z.infer<typeof leagueTableSchema>;
export class LeagueTableDto extends createZodDto(leagueTableSchema) {}

const glancePlayerSchema = z
  .object({
    player_id: z.number().int(),
    name: z.string(),
    nickname: z.string().nullable(),
    value: z.number(),
  })
  .nullable();

const glanceSchema = z.object({
  wins: z.number().int(),
  draws: z.number().int(),
  losses: z.number().int(),
  gf: z.number().int(),
  ga: z.number().int(),
  xg_for: z.number(),
  xg_against: z.number(),
  top_scorer: glancePlayerSchema.describe('Most goals in the season, penalties included.'),
  top_creator: glancePlayerSchema.describe('Most assists in the season.'),
});

export const teamHeaderSchema = z.object({
  team_id: z.number().int(),
  name: z.string(),
  comp_season: z.string(),
  competition_name: z.string().nullable(),
  season_name: z.string().nullable(),
  matches: z.number().int(),
  rank: z
    .number()
    .int()
    .nullable()
    .describe('Table position (points, then goal difference, then goals for).'),
  teams: z.number().int(),
  caveats: z.array(z.string()),
  seasons: z.array(
    z.object({
      comp_season: z.string(),
      competition_name: z.string().nullable(),
      season_name: z.string().nullable(),
      matches: z.number().int(),
    }),
  ),
  glance: glanceSchema.describe(
    'The season in brief: record, goals, chances and the standout players.',
  ),
});
export type TeamHeader = z.infer<typeof teamHeaderSchema>;
export class TeamHeaderDto extends createZodDto(teamHeaderSchema) {}

export class TeamDashboardDto extends createZodDto(DashboardSchema) {}
