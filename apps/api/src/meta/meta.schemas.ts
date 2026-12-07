import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const metaSchema = z.object({
  data_version: z.string(),
  built_at: z.string().describe('UTC timestamp of the database build.'),
  pipeline_version: z.string(),
  xg_model_id: z.string(),
  xt_grid_id: z.string(),
  scope: z.string().describe('The data scope the API serves (DATA_SCOPE).'),
  competitions: z.array(
    z.object({
      comp_season: z.string(),
      competition: z.string(),
      season: z.string(),
      kind: z.enum(['league', 'tournament']),
      matches_claimed: z.number().int(),
      matches_ingested: z.number().int(),
    }),
  ),
  coverage: z
    .array(
      z.object({
        comp_season: z.string(),
        claimed: z.number().int(),
        listed: z.number().int(),
        retrieved: z.number().int(),
      }),
    )
    .describe(
      'Matches the source claims vs. matches listed vs. matches retrieved, per competition-season.',
    ),
  age_coverage: z.object({
    players: z.number().int(),
    players_with_age: z.number().int(),
    pct: z
      .number()
      .describe('Share of players with a known age, 0-100. Age is enrichment, never guaranteed.'),
  }),
  attribution: z.object({
    text: z.string(),
    url: z.string(),
    logo_required: z
      .boolean()
      .describe('StatsBomb licence section 1.4: publications must carry the logo.'),
  }),
});
export type Meta = z.infer<typeof metaSchema>;
export class MetaDto extends createZodDto(metaSchema) {}
