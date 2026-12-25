import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const momentsParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class MomentsParamsDto extends createZodDto(momentsParamsSchema) {}

const personSchema = z.object({
  player_id: z.number().int(),
  name: z.string().describe('The known name, else the legal name.'),
});

export const ORIGINS = [
  'penalty',
  'direct_free_kick',
  'corner',
  'free_kick',
  'long_throw',
  'counter',
  'high_win',
  'build_up',
  'open_play',
] as const;
export const TAGS = ['goal', 'big_chance', 'counter', 'high_win', 'set_piece'] as const;
export const START_HOWS = [
  'interception',
  'tackle',
  'recovery',
  'keeper',
  'corner',
  'free_kick',
  'throw_in',
  'goal_kick',
  'kick_off',
  'penalty',
  'other',
] as const;
export const LOST_HOWS = [
  'pass',
  'corner',
  'miscontrol',
  'dispossessed',
  'dribble',
  'shot',
  'other',
] as const;
export const ACTION_KINDS = [
  'win',
  'pass',
  'carry',
  'dribble',
  'shot',
  'own_goal',
  'other',
] as const;

const actionSchema = z.object({
  idx: z.number().int(),
  kind: z.enum(ACTION_KINDS),
  x: z.number(),
  y: z.number(),
  end_x: z.number().nullable(),
  end_y: z.number().nullable(),
  completed: z.boolean().describe('False only for a pass or a dribble that failed.'),
  cross: z.boolean(),
  through_ball: z.boolean(),
  xt: z.number().nullable().describe('Expected threat added; passes and carries only.'),
});

const stepSchema = z.object({
  n: z.number().int().describe('From 1.'),
  minute: z.number().int(),
  second: z.number().int(),
  player: personSchema.nullable(),
  actions: z.array(actionSchema),
});

const positionSchema = z.object({
  x: z.number(),
  y: z.number(),
  teammate: z.boolean().describe('True for the attacking team.'),
  keeper: z.boolean(),
  player: personSchema.nullable(),
});

const momentSchema = z.object({
  id: z.number().int().describe('Event idx of the goal, or of the best shot.'),
  period: z.number().int(),
  minute: z.number().int(),
  second: z.number().int(),
  team_id: z.number().int().describe('The attacking team.'),
  side: z.enum(['home', 'away']),
  goal: z.boolean(),
  own_goal: z.boolean(),
  outcome: z.string().nullable().describe("The shot's outcome; null for an own goal."),
  xg: z.number().nullable(),
  player: personSchema.nullable().describe('The shooter, or who scored the own goal.'),
  score_after: z.object({ home: z.number().int(), away: z.number().int() }),
  origin: z.enum(ORIGINS),
  tags: z.array(z.enum(TAGS)),
  start: z.object({
    how: z.enum(START_HOWS),
    lost_by: z
      .object({ player: personSchema.nullable(), how: z.enum(LOST_HOWS) })
      .nullable()
      .describe('The opponent who lost the ball; null when the data does not show it.'),
  }),
  seconds: z.number().describe('From the start of the move; for a penalty, up to the foul.'),
  passes: z.number().int().describe('Completed passes.'),
  metres_gained: z.number().int(),
  best_pass_step: z
    .number()
    .int()
    .nullable()
    .describe('The step holding the pass that added the most expected threat (xT).'),
  foul: z
    .object({
      by: personSchema.nullable(),
      on: personSchema.nullable(),
      minute: z.number().int(),
      second: z.number().int(),
    })
    .nullable()
    .describe('Penalties only.'),
  steps: z.array(stepSchema),
  positions: z
    .array(positionSchema)
    .nullable()
    .describe(
      "Players at the shot, in the attacking team's frame; the shooter is not listed. Null when the source gave none.",
    ),
});

export const matchMomentsSchema = z.object({
  match_id: z.number().int(),
  moments: z.array(momentSchema).describe('In match order.'),
});
export class MatchMomentsDto extends createZodDto(matchMomentsSchema) {}

export type MatchMoments = z.infer<typeof matchMomentsSchema>;
export type Moment = z.infer<typeof momentSchema>;
export type Step = z.infer<typeof stepSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Person = z.infer<typeof personSchema>;
export type Position = z.infer<typeof positionSchema>;
