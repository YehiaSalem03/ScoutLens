import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const modelStatus = z.object({
  role: z.enum(['lookup', 'write', 'narrate']),
  provider: z.enum(['groq', 'gemini']),
  model: z.string(),
  keys: z.number().describe('Keys that take turns on this model.'),
  requests_today: z.number().describe('Summed over the keys.'),
  requests_left: z.number().describe('Requests the keys may still make today, summed.'),
  tokens_today: z.number(),
  circuit: z.enum(['closed', 'open', 'half_open']),
  reopens_at: z.string().nullable().describe('ISO time an open circuit allows a probe.'),
});

/** Never carries a key, a base URL or any env value beyond model ids. */
export const aiStatusSchema = z.object({
  enabled: z.boolean().describe('AI_ENABLED kill switch.'),
  configured: z.boolean().describe('At least one provider key is set.'),
  available: z.boolean(),
  reason: z.string().nullable().describe('Why AI is unavailable right now; null when available.'),
  models: z.array(modelStatus).describe('By role, each in the order the models are tried.'),
  usage: z.object({
    day: z.string(),
    calls: z.number(),
    tokens: z.number(),
    spend_usd: z.number(),
    budget_usd: z.number().nullable(),
    ledger: z.enum(['file', 'stdout']),
  }),
});
export class AiStatusDto extends createZodDto(aiStatusSchema) {}
export type AiStatus = z.infer<typeof aiStatusSchema>;
