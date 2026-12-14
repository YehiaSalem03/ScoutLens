import { CardSchema, DashboardSchema, POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** The competition-season, e.g. `9001_1`. Optional everywhere: the season with most minutes is used and echoed back. */
const compField = z
  .string()
  .min(1)
  .max(40)
  .optional()
  .describe('Competition-season id; defaults to the one the player has most minutes in.');

export const playerParamsSchema = z.object({ id: z.coerce.number().int().positive() });
export class PlayerParamsDto extends createZodDto(playerParamsSchema) {}

export const playerCompQuerySchema = z.object({ comp: compField });
export class PlayerCompQueryDto extends createZodDto(playerCompQuerySchema) {}

export const playerDashboardQuerySchema = z.object({
  comp: compField,
  window: z
    .string()
    .max(20)
    .optional()
    .describe(
      '`last_5`, `last_10` or `season`. An unknown value falls back to `season`. Default `last_5`.',
    ),
});
export class PlayerDashboardQueryDto extends createZodDto(playerDashboardQuerySchema) {}

export const PITCH_KINDS = ['shots', 'touches', 'passes', 'creation', 'defensive'] as const;
export type PitchKind = (typeof PITCH_KINDS)[number];

export const pitchParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  kind: z.enum(PITCH_KINDS),
});
export class PitchParamsDto extends createZodDto(pitchParamsSchema) {}

const seasonEntrySchema = z.object({
  comp_season: z.string(),
  competition_name: z.string().nullable(),
  season_name: z.string().nullable(),
  team_id: z.number().int().nullable(),
  team_name: z.string().nullable(),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  minutes: z.number(),
  matches: z.number().int(),
});

export const playerHeaderSchema = z.object({
  player_id: z.number().int(),
  name: z.string(),
  nickname: z.string().nullable(),
  country: z.string().nullable(),
  comp_season: z
    .string()
    .describe('The competition-season every figure on the profile is read from.'),
  competition_name: z.string().nullable(),
  season_name: z.string().nullable(),
  team_id: z.number().int().nullable(),
  team_name: z
    .string()
    .nullable()
    .describe('The team with most minutes in this competition-season.'),
  position_group: z.enum(POSITION_GROUPS).nullable(),
  role_label: z.string().nullable(),
  minutes: z.number(),
  matches: z.number().int(),
  age_at_start: z
    .number()
    .nullable()
    .describe('NULL when unknown (Wikidata enrichment); never guessed.'),
  age_source: z.string().nullable(),
  seasons: z
    .array(seasonEntrySchema)
    .describe('Every competition-season the player appears in, most minutes first.'),
});
export type PlayerHeader = z.infer<typeof playerHeaderSchema>;
export class PlayerHeaderDto extends createZodDto(playerHeaderSchema) {}

export class PlayerDashboardDto extends createZodDto(DashboardSchema) {}
export class PitchCardDto extends createZodDto(CardSchema) {}
