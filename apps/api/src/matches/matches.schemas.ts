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
  match_week: z
    .number()
    .int()
    .nullable()
    .describe(
      'Gameweek as the source numbers it (a postponed game sits in its official gameweek); null when the source gave none.',
    ),
  home: teamRefSchema,
  away: teamRefSchema,
  home_score: z.number().int().nullable(),
  away_score: z.number().int().nullable(),
});

export const matchListSchema = z.array(matchSummarySchema);
export class MatchListDto extends createZodDto(matchListSchema) {}

export const matchOutcomesQuerySchema = matchListQuerySchema.pick({ comp: true });
export class MatchOutcomesQueryDto extends createZodDto(matchOutcomesQuerySchema) {}

const chance = z.number().nullable().describe('0 to 1; null when the xG model was not applied.');

export const matchOutcomesSchema = z.array(
  z.object({
    match_id: z.number().int(),
    home_team_id: z.number().int(),
    away_team_id: z.number().int(),
    p_home: chance,
    p_draw: chance,
    p_away: chance,
  }),
);
export class MatchOutcomesDto extends createZodDto(matchOutcomesSchema) {}

export const hardestGoalQuerySchema = matchOutcomesQuerySchema.extend({
  team: z.coerce.number().int().positive(),
});
export class HardestGoalQueryDto extends createZodDto(hardestGoalQuerySchema) {}

export const hardestGoalSchema = z.object({
  goal: z
    .object({
      match_id: z.number().int(),
      moment_id: z.number().int().describe("The goal's event idx, as the match moments number it."),
      match_date: z.string().describe('ISO date, YYYY-MM-DD.'),
      minute: z.number().int(),
      xg: z.number(),
      player: z.object({ player_id: z.number().int(), name: z.string() }),
      opponent: teamRefSchema,
      replay_enabled: z.boolean(),
    })
    .nullable()
    .describe('Null when the team scored no goal with an xG, penalties and own goals aside.'),
});
export class HardestGoalDto extends createZodDto(hardestGoalSchema) {}

const lineupPlayerSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  started: z.boolean(),
  minutes: z.number().nullable(),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  position: z
    .string()
    .nullable()
    .describe(
      'The StatsBomb position name: the Starting XI position for a starter, the first position played for a substitute. Null when the source gave none.',
    ),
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
  formations: z
    .object({ home: z.string().nullable(), away: z.string().nullable() })
    .describe("Each side's announced formation, e.g. '4-2-3-1'; null when the source gave none."),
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

const teamMatchStatsSchema = z.object({
  goals: z.number().int(),
  xg: z.number().nullable().describe('Null when the xG model was not applied to this match.'),
  npxg: z.number().nullable(),
  shots: z.number().int(),
  shots_on_target: z.number().int(),
  big_chances: z
    .number()
    .int()
    .describe('Shots with xG at or above the big-chance threshold (TUNABLES.match.bigChanceXg).'),
  possession_pct: z
    .number()
    .nullable()
    .describe("Share of the two sides' passes, not timed possession; the screen labels it so."),
  passes: z.number().int(),
  pass_pct: z.number().nullable().describe('Completed passes as a percentage of passes.'),
  final_third_passes: z.number().int(),
  corners: z.number().int(),
  fouls: z.number().int(),
  yellow_cards: z.number().int().describe('A second yellow counts here as well as in red cards.'),
  red_cards: z.number().int(),
  offsides: z.number().int(),
  saves: z.number().int(),
  tackles_interceptions: z.number().int().describe('Won tackles plus won interceptions.'),
  xt: z.number().nullable().describe('Expected threat added by passes and carries.'),
});

const ratingPartSchema = z.object({ label: z.string(), value: z.number() });

const playerMatchStatsSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  team_id: z.number().int(),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  minutes: z.number(),
  started: z.boolean(),
  goals: z.number().int(),
  assists: z.number().int(),
  shots: z.number().int(),
  xg: z.number().nullable(),
  xa: z.number().nullable(),
  key_passes: z.number().int(),
  passes: z.number().int(),
  pass_pct: z.number().nullable(),
  progressive_passes: z.number().int(),
  touches: z.number().int(),
  dribbles: z.number().int().describe('Completed dribbles.'),
  tackles_interceptions: z.number().int(),
  aerials_won: z.number().int().describe('Events flagged aerial_won.'),
  aerials_lost: z.number().int().describe("Duels of type 'Aerial Lost'."),
  counterpressures: z.number().int().describe('Pressures flagged as counterpresses.'),
  xt: z.number().nullable(),
  yellow_cards: z.number().int(),
  red_cards: z.number().int(),
  rating: z
    .number()
    .nullable()
    .describe('ScoutLens match rating, 3 to 10; null under 10 minutes played.'),
  rating_parts: z
    .array(ratingPartSchema)
    .describe('What the rating was built from; the values add up to the rating.'),
});

export const matchStatsSchema = z.object({
  teams: z.object({ home: teamMatchStatsSchema, away: teamMatchStatsSchema }),
  players: z.array(playerMatchStatsSchema),
});
export class MatchStatsDto extends createZodDto(matchStatsSchema) {}

export type TeamMatchStats = z.infer<typeof teamMatchStatsSchema>;
export type PlayerMatchStats = z.infer<typeof playerMatchStatsSchema>;
export type MatchStats = z.infer<typeof matchStatsSchema>;
export type MatchSummary = z.infer<typeof matchSummarySchema>;
export type MatchOutcome = z.infer<typeof matchOutcomesSchema>[number];
export type HardestGoal = z.infer<typeof hardestGoalSchema>;
export type MatchDetail = z.infer<typeof matchDetailSchema>;
