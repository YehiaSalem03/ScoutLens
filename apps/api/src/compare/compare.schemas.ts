import { DashboardSchema, TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** Two or three player ids, comma-separated (`?ids=1,2,3`); the bounds are the PLAN §7 limits. */
const IDS_PATTERN = /^\d{1,9}(,\d{1,9}){1,2}$/;

/** The `ids` field, shared with the narration request so both validate the same string. */
export const compareIdsSchema = z
  .string()
  .max(40)
  .regex(
    IDS_PATTERN,
    `ids must be ${TUNABLES.compare.minPlayers.value} to ${TUNABLES.compare.maxPlayers.value} comma-separated player ids`,
  )
  .describe('Two or three player ids, comma-separated, all different.');

export const compareQuerySchema = z.object({
  ids: compareIdsSchema,
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe(
      'Competition-season to read every player in; each player defaults to the one with most minutes.',
    ),
});
export type CompareQuery = z.infer<typeof compareQuerySchema>;
export class CompareQueryDto extends createZodDto(compareQuerySchema) {}

export class CompareDashboardDto extends createZodDto(DashboardSchema) {}

/** Parses an already-validated `ids` string. */
export function parseIds(ids: string): number[] {
  return ids.split(',').map(Number);
}
