import { POSITION_GROUPS, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const T = TUNABLES.squadLab;

const compField = z
  .string()
  .min(1)
  .max(40)
  .optional()
  .describe("Competition-season id; defaults to the team's fullest season.");

export const lineupParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class LineupParamsDto extends createZodDto(lineupParamsSchema) {}
export const lineupQuerySchema = z.object({ comp: compField });
export class LineupQueryDto extends createZodDto(lineupQuerySchema) {}

const slotPlayerSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  minutes: z.number(),
  minutes_share: z
    .number()
    .describe('Minutes played over the minutes the team had available (matches x 90), 0..1.'),
});

export const lineupSchema = z.object({
  team_id: z.number().int(),
  name: z.string(),
  comp_season: z.string(),
  matches: z.number().int(),
  formation: z
    .string()
    .describe(
      "The team's most-used starting formation, e.g. '4-2-3-1'. A fixed '4-2-3-1' display layout when the source recorded no formation.",
    ),
  slots: z.array(
    z.object({
      slot_id: z.string(),
      position_group: z.enum(POSITION_GROUPS),
      position: z
        .string()
        .nullable()
        .describe('The StatsBomb position name the slot stands for; null in the fixed layout.'),
      label: z.string(),
      x: z.number().describe('Percent from the left of the drawn pitch.'),
      y: z.number().describe('Percent from the top of the drawn pitch; own goal at the bottom.'),
      player: slotPlayerSchema
        .nullable()
        .describe('Null when the team used fewer players in this group.'),
    }),
  ),
  caveats: z.array(z.string()),
});
export type SquadLineup = z.infer<typeof lineupSchema>;
export class SquadLineupDto extends createZodDto(lineupSchema) {}

export const whatIfBodySchema = z.object({
  teamId: z.number().int().positive(),
  comp: compField,
  slot: z.string().min(1).max(20).describe("A slot id from the team's lineup, e.g. 'ST1'."),
  outgoingId: z.number().int().positive(),
  incomingId: z.number().int().positive(),
  incomingComp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe("The incoming player's competition-season; defaults to the one with most minutes."),
  minutesShare: z
    .number()
    .min(T.minutesShareMin.value)
    .max(1)
    .describe("Share of the slot's 90 minutes the incoming player plays."),
  finishingRegresses: z
    .boolean()
    .describe('True: use npxG instead of goals, assuming finishing returns to chance quality.'),
  adjustment: z
    .number()
    .min(T.adjustmentMin.value)
    .max(T.adjustmentMax.value)
    .describe('League-strength scale on the whole change; 1 = none.'),
});
export class WhatIfBodyDto extends createZodDto(whatIfBodySchema) {}

const playerLineSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  comp_season: z.string(),
  contribution_per90: z.number().nullable().describe('(goals or npxG) + xA per 90, unrounded.'),
});

export const whatIfResultSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable().describe('Why no estimate was made; null when available.'),
  current: z.object({ xg_for_per_match: z.number().nullable() }).nullable(),
  projected: z.object({ xg_for_per_match: z.number().nullable() }).nullable(),
  delta: z
    .object({
      xg_for_per_match: z.number().describe('Rounded to 0.1.'),
      season_goals: z.number().describe('Rounded to 0.5.'),
      xg_against: z.object({
        available: z.literal(false),
        reason: z.string(),
      }),
    })
    .nullable(),
  range: z
    .object({
      xg_for_per_match_low: z.number(),
      xg_for_per_match_high: z.number(),
      season_goals_low: z.number(),
      season_goals_high: z.number(),
      method: z.string(),
    })
    .nullable(),
  range_reason: z.string().nullable().describe('Why there is no range when `range` is null.'),
  outgoing: playerLineSchema.nullable(),
  incoming: playerLineSchema.nullable(),
  matches: z.number().int().nullable().describe('Matches the change is spread over.'),
  assumptions: z.array(z.string()),
  caveat: z.string(),
  badge: z.literal('Estimate'),
});
export type WhatIfResult = z.infer<typeof whatIfResultSchema>;
export class WhatIfResultDto extends createZodDto(whatIfResultSchema) {}

export const XG_AGAINST_REASON =
  'Not estimated: event data cannot attribute chances conceded to an individual defender.';
