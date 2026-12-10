import { TUNABLES } from '@scoutlens/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const investigateRequestSchema = z.object({
  team_id: z.number().int().positive().describe('The team to investigate.'),
  comp: z
    .string()
    .min(1)
    .max(40)
    .optional()
    .describe("Competition-season id; defaults to the league's fullest season."),
  question: z
    .string()
    .min(1)
    .max(TUNABLES.ai.userInputMaxChars.value)
    .optional()
    .describe(
      'What to look into. Defaults to "where did the season change". At most 500 characters.',
    ),
});
export class InvestigateRequestDto extends createZodDto(investigateRequestSchema) {}

/**
 * One line of the NDJSON response. The stream is `start`, then a `step` per tool call as it
 * happens, then exactly one `answer` or `error`, then the connection closes. `answer.response`
 * has the same shape as POST /ai/chat's body.
 */
export const investigateEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), team_id: z.number().int(), question: z.string() }),
  z.object({
    type: z.literal('step'),
    n: z.number().int(),
    tool: z.string(),
    handle: z.string().nullable(),
    ok: z.boolean(),
    note: z.string(),
  }),
  z.object({ type: z.literal('answer'), response: z.unknown() }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);
export type InvestigateEvent = z.infer<typeof investigateEventSchema>;
