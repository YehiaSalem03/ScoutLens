import { POSITION_GROUPS } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const rolesQuerySchema = z.object({
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe('Competition-season; defaults to the one with most profiled players.'),
  pos: z.enum(POSITION_GROUPS).optional().describe('Restrict to one position group.'),
});
export class RolesQueryDto extends createZodDto(rolesQuerySchema) {}

export const roleSummarySchema = z.object({
  comp_season: z.string(),
  position_group: z.enum(POSITION_GROUPS),
  role_id: z
    .number()
    .int()
    .describe('1-based within the position group; (position_group, role_id) identifies a role.'),
  role_label: z
    .string()
    .describe('Written by a person from the centroid profile (docs/roles-validation.md).'),
  size: z.number().int().describe('Profiled players of this role in the competition-season.'),
  centroid: z
    .array(z.object({ metric_id: z.string(), label: z.string(), z: z.number() }))
    .describe("Mean z-score of the role's members on every profile dimension, in catalog order."),
  exemplars: z
    .array(
      z.object({
        player_id: z.number().int(),
        name: z.string(),
        team_name: z.string().nullable(),
        minutes: z.number(),
      }),
    )
    .describe('The members closest to the role centroid.'),
});
export type RoleSummary = z.infer<typeof roleSummarySchema>;

export const rolesResultSchema = z.object({
  comp_season: z.string().nullable(),
  roles: z.array(roleSummarySchema),
  empty_reason: z.string().nullable().describe('Why there are no roles, when there are none.'),
});
export type RolesResult = z.infer<typeof rolesResultSchema>;
export class RolesResultDto extends createZodDto(rolesResultSchema) {}
