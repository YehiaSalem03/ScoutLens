import { CardSchema } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { playerHeaderSchema } from './players.schemas';

const similarRowSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  team_name: z.string().nullable(),
  comp_season: z.string(),
  position_group: z.string(),
  role_label: z.string().nullable(),
  minutes: z.number(),
  score: z.number(),
});

/**
 * What the printed player report needs in one request, so the page is one fetch and one
 * consistent snapshot of the data version. Cards that failed are named, not silently dropped.
 */
export const reportPayloadSchema = z.object({
  header: playerHeaderSchema,
  summary: z.object({
    sentences: z.array(z.string()),
    points: z
      .array(
        z.object({
          id: z.enum(['type', 'stands_out', 'worry', 'certainty']),
          text: z.string(),
        }),
      )
      .describe('Always four: type, stands_out, worry and certainty, in that order.'),
    source: z.literal('deterministic').describe('The report never carries model-written prose.'),
  }),
  facts: z
    .object({ np_goals: z.number().nullable(), assists: z.number().nullable() })
    .describe('Season totals; null for a goalkeeper or when the figures could not be read.'),
  cards: z
    .array(CardSchema)
    .describe(
      'report_metrics, highlights, radar, shot_map and, by position group, heatmap or shots_faced, when they could be built.',
    ),
  failed_cards: z.array(z.string()),
  similar: z.object({
    available: z.boolean(),
    reason: z.string().nullable(),
    rows: z.array(similarRowSchema).describe('Top five neighbours.'),
  }),
  data_window: z.object({
    comp_season: z.string(),
    competition_name: z.string().nullable(),
    season_name: z.string().nullable(),
    matches_ingested: z.number().int().nullable(),
    matches_claimed: z.number().int().nullable(),
    data_version: z.string(),
    built_at: z.string(),
  }),
  attribution: z.object({ text: z.string(), url: z.string(), logo_required: z.boolean() }),
  generated_at: z.string().describe('ISO timestamp of this response; the report is never cached.'),
});
export type ReportPayload = z.infer<typeof reportPayloadSchema>;
export class ReportPayloadDto extends createZodDto(reportPayloadSchema) {}
