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
  /** AI layer summary; the full picture is GET /ai/status. Never carries keys. */
  llm: z.object({
    status: z
      .enum(['ok', 'disabled', 'not_configured', 'unavailable'])
      .describe(
        'ok = a provider can take a call; unavailable = configured but paused or over budget.',
      ),
    calls_today: z.number(),
    spend_usd: z.number(),
    budget_usd: z.number().nullable(),
    reason: z.string().nullable(),
  }),
});
export class HealthDto extends createZodDto(healthSchema) {}
