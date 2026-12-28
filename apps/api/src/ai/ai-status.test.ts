import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env';
import { aiStatusSchema } from './ai-status.schemas';
import { AiStatusService } from './ai-status.service';
import { llmConfigFromEnv, slotsOf } from './llm/config';
import { LlmClient } from './llm/llm-client';
import { UsageLedger } from './llm/usage-ledger';

function build(env: Record<string, string>) {
  const cfg = llmConfigFromEnv(loadEnv({ LLM_USAGE_LOG_ENABLED: '0', ...env }));
  const ledger = new UsageLedger({
    dir: null,
    limits: cfg.limits,
    slots: cfg.providers.flatMap((p) => slotsOf(p).map((k) => k.slot)),
    stdout: () => {},
  });
  const client = new LlmClient({ config: cfg, ledger });
  return { svc: new AiStatusService(cfg, client, ledger), ledger };
}

describe('AiStatusService', () => {
  it('reports not configured with no keys', () => {
    const s = build({}).svc.status();
    expect(s).toMatchObject({ enabled: true, configured: false, available: false, models: [] });
    expect(s.reason).toMatch(/No AI provider/);
  });

  it('reports the kill switch', () => {
    expect(build({ GROQ_API_KEY: 'k', AI_ENABLED: '0' }).svc.status()).toMatchObject({
      enabled: false,
      available: false,
      reason: 'AI is switched off.',
    });
  });

  it('lists the models in order with requests used and left over the keys, never a key', () => {
    const { svc, ledger } = build({
      GROQ_API_KEY: 'sk-secret-123',
      GEMINI_API_KEY_1: 'sk-secret-456',
      GEMINI_API_KEY_2: 'sk-secret-789',
    });
    for (const slot of ['gemini#1', 'gemini#1', 'gemini#2']) {
      ledger.record({
        kind: 'chat',
        provider: 'gemini',
        slot,
        model: 'gemini-helium',
        priced: true,
        freeTier: true,
        inputTokens: 90,
        outputTokens: 10,
        cachedInputTokens: 0,
        costInputUsd: 0,
        costOutputUsd: 0,
        costUsd: 0,
        rates: { input_per_1m: 0, output_per_1m: 0 },
      });
    }
    const s = svc.status();
    expect(s.available).toBe(true);
    expect(s.models.filter((m) => m.role === 'write').map((m) => m.model)).toEqual([
      'gemini-helium',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'qwen/qwen3.8-27b',
      'gemini-3.5-flash-lite',
    ]);
    expect(s.models.find((m) => m.model === 'gemini-helium')).toMatchObject({
      role: 'write',
      provider: 'gemini',
      keys: 2,
      requests_today: 3,
      requests_left: 37,
      tokens_today: 300,
      circuit: 'closed',
      reopens_at: null,
    });
    expect(s.usage).toMatchObject({
      calls: 3,
      tokens: 300,
      spend_usd: 0,
      budget_usd: null,
      ledger: 'stdout',
    });
    expect(JSON.stringify(s)).not.toContain('sk-secret');
    expect(aiStatusSchema.safeParse(s).success).toBe(true);
  });
});
