import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env';
import { AiStatusService } from './ai-status.service';
import { llmConfigFromEnv } from './llm/config';
import { LlmClient } from './llm/llm-client';
import { UsageLedger } from './llm/usage-ledger';

function build(env: Record<string, string>) {
  const cfg = llmConfigFromEnv(loadEnv({ LLM_USAGE_LOG_ENABLED: '0', ...env }));
  const ledger = new UsageLedger({
    dir: null,
    limits: cfg.limits,
    stopFraction: cfg.stopFraction,
    stdout: () => {},
  });
  const client = new LlmClient({ config: cfg, ledger });
  return { svc: new AiStatusService(cfg, client, ledger), ledger };
}

describe('AiStatusService', () => {
  it('reports not configured with no keys', () => {
    const s = build({}).svc.status();
    expect(s).toMatchObject({ enabled: true, configured: false, available: false, providers: [] });
    expect(s.reason).toMatch(/No AI provider/);
  });

  it('reports the kill switch', () => {
    expect(build({ GROQ_API_KEY: 'k', AI_ENABLED: '0' }).svc.status()).toMatchObject({
      enabled: false,
      available: false,
      reason: 'AI is switched off.',
    });
  });

  it('shows usage against the 80% stop line and never leaks a key', () => {
    const { svc, ledger } = build({
      GROQ_API_KEY: 'sk-secret-123',
      GEMINI_API_KEY: 'sk-secret-456',
    });
    ledger.record({
      kind: 'chat',
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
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
    const s = svc.status();
    expect(s.available).toBe(true);
    expect(s.providers[0]).toMatchObject({
      id: 'groq',
      circuit: 'closed',
      requests_today: 1,
      request_stop: 800,
      tokens_today: 100,
      token_stop: 160_000,
      within_budget: true,
    });
    expect(s.usage).toMatchObject({
      calls: 1,
      tokens: 100,
      spend_usd: 0,
      budget_usd: null,
      ledger: 'stdout',
    });
    expect(JSON.stringify(s)).not.toContain('sk-secret');
  });
});
