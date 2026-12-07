import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const healthSchema = z.object({
  status: z.enum(['ok', 'error']),
  checks: z.object({
    duckdb: z.enum(['ok', 'fail']).describe('The database opens read-only and answers a query.'),
    data_version: z.enum(['ok', 'fail']).describe('meta.data_version is readable.'),
  }),
  data_version: z.string().nullable(),
  scope: z.string(),
  uptime_s: z.number(),
  /** Reserved for phase 6a (LLM configured / budget / circuit state). */
  llm: z.object({ status: z.literal('not_configured') }),
});
export class HealthDto extends createZodDto(healthSchema) {}
