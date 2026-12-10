import { TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const SPEEDS = TUNABLES.replay.speeds.value;

export const replayParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class ReplayParamsDto extends createZodDto(replayParamsSchema) {}

export const replayQuerySchema = z.object({
  from: z.coerce
    .number()
    .int()
    .min(0)
    .default(0)
    .describe(
      'Event index (`idx`) to start from, inclusive. A `Last-Event-ID` header overrides it and resumes after that event.',
    ),
  speed: z.coerce
    .number()
    .refine((v) => SPEEDS.includes(v), { message: `speed must be one of ${SPEEDS.join(', ')}` })
    .default(1)
    .describe('Playback speed, times real time.'),
  focusPlayer: z.coerce
    .number()
    .int()
    .positive()
    .optional()
    .describe("A player of this match: frames then carry that player's running totals."),
});
export class ReplayQueryDto extends createZodDto(replayQuerySchema) {}

const sides = z.object({ home: z.number(), away: z.number() });

const per90Schema = z.object({
  xg_for: z.number().nullable(),
  xg_against: z.number().nullable(),
  xt_for: z.number().nullable(),
});

/** One substitution's effect on its team, from equal-length windows either side of the change. */
export const subImpactSchema = z.object({
  team_id: z.number().int(),
  side: z.enum(['home', 'away']),
  player_off: z.number().int(),
  player_on: z.number().int(),
  minute: z.number().int(),
  t_ms: z.number(),
  available: z.boolean(),
  reason: z.string().nullable().describe('Why the figures are n/a; null when available.'),
  window_minutes: z
    .number()
    .nullable()
    .describe('Length of EACH of the two windows; both sides are always equal.'),
  before: per90Schema.nullable(),
  after: per90Schema.nullable(),
  delta: per90Schema.nullable().describe('after minus before.'),
});

export const replayFrameSchema = z.object({
  idx: z.number().int().describe('Event index; also the SSE `id`, so EventSource resume works.'),
  period: z.number().int(),
  minute: z.number().int(),
  second: z.number().int(),
  t_ms: z
    .number()
    .describe('Elapsed play time in ms (periods stacked), the clock the stream runs on.'),
  event: z.object({
    type: z.string(),
    outcome: z.string().nullable(),
    team_id: z.number().int(),
    side: z.enum(['home', 'away']),
    player_id: z.number().int().nullable(),
    player_name: z.string().nullable(),
    x: z
      .number()
      .nullable()
      .describe(
        'Pitch coordinates are in the HOME team frame (120 x 80, home attacks left to right), so both teams share one pitch.',
      ),
    y: z.number().nullable(),
    end_x: z.number().nullable(),
    end_y: z.number().nullable(),
    xg: z.number().nullable().describe('Shots only; null when the xG model was not applied.'),
    xt_added: z.number().nullable(),
  }),
  score: z
    .object({ home: z.number().int(), away: z.number().int() })
    .describe('Running score; penalty shoot-out kicks are not counted.'),
  xg: sides
    .nullable()
    .describe('Cumulative xG per side; null when the xG model was not applied to this match.'),
  momentum: sides
    .nullable()
    .describe('xT added over the last 5 minutes per side; null when the xT grid was not applied.'),
  sub_impact: z
    .array(subImpactSchema)
    .nullable()
    .describe(
      'Substitutions made so far. Null means unchanged since the last frame that carried it; the first frame of a connection always carries it.',
    ),
  focus: z
    .object({
      player_id: z.number().int(),
      involved: z.boolean().describe('This event is by, or received by, the focus player.'),
      totals: z.object({
        events: z.number().int(),
        shots: z.number().int(),
        goals: z.number().int(),
        xg: z.number().nullable(),
        xt_added: z.number().nullable(),
      }),
    })
    .nullable(),
  final: z.boolean().describe('The last frame of the match; an `end` event follows.'),
});
export class ReplayFrameDto extends createZodDto(replayFrameSchema) {}

export type ReplayFrame = z.infer<typeof replayFrameSchema>;
export type SubImpact = z.infer<typeof subImpactSchema>;
