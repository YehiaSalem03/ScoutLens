import { describe, expect, it } from 'vitest';
import { EnvError, loadEnv } from '../../config/env';
import { llmConfigFromEnv } from './config';
import { billedUsage, LlmClient } from './llm-client';
import { estimateCost } from './pricing';
import { BUDGET_REASON, LlmUnavailableError, type TransportResponse } from './types';
import { UsageLedger } from './usage-ledger';

const reply: TransportResponse = {
  content: 'ok',
  toolCalls: [],
  usage: { inputTokens: 1_000_000, outputTokens: 100_000, cachedInputTokens: 200_000 },
  finishReason: 'stop',
  model: 'gemini-3.5-flash-lite',
};

function client(env: Record<string, string>) {
  const config = llmConfigFromEnv(loadEnv({ GEMINI_API_KEY: 'k', ...env }));
  const ledger = new UsageLedger({
    dir: null,
    limits: config.limits,
    stopFraction: config.stopFraction,
    dailyBudgetUsd: config.dailyBudgetUsd,
    stdout: () => undefined,
  });
  const llm = new LlmClient({
    config,
    ledger,
    transportFactory: () => ({ complete: async () => reply }),
  });
  const ask = () =>
    llm.complete({
      kind: 'chat',
      role: 'agent',
      messages: [{ role: 'user', content: 'hi' }],
      maxOutputTokens: 10,
    });
  return { llm, ledger, ask };
}

describe('a paid Gemini key', () => {
  const paid = { LLM_GEMINI_PAID: 'true', LLM_DAILY_BUDGET_USD: '0.5' };

  it('is priced at the paid rates, so the dollar limit stops the calls', async () => {
    const { llm, ledger, ask } = client(paid);
    await ask();
    // 800k in at $0.30, 200k cached at $0.03, 100k out at $2.50 per 1M.
    expect(ledger.snapshot().spendUsd).toBe(0.496);
    await ask();
    await expect(ask()).rejects.toMatchObject({ code: 'budget', reason: BUDGET_REASON });
    await expect(ask()).rejects.toBeInstanceOf(LlmUnavailableError);
    expect(llm.availability()).toMatchObject({ available: false, reason: BUDGET_REASON });
  });

  it('counts thinking tokens that only show in the total as output', () => {
    const tokens = { prompt_tokens: 100, completion_tokens: 20 };
    expect(billedUsage({ ...tokens, total_tokens: 170 }).outputTokens).toBe(70);
    expect(billedUsage({ ...tokens, total_tokens: 120 }).outputTokens).toBe(20);
  });

  it('leaves a free key at zero cost, so the dollar limit never trips', async () => {
    const { ledger, ask } = client({ LLM_DAILY_BUDGET_USD: '0.5' });
    await ask();
    await ask();
    await ask();
    expect(ledger.snapshot().spendUsd).toBe(0);
    expect(estimateCost('gemini-3.5-flash-lite', reply.usage!).freeTier).toBe(true);
  });

  const refusal = (env: Record<string, string>): string => {
    try {
      loadEnv(env);
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      return (e as EnvError).issues.join('\n');
    }
    throw new Error('the environment was accepted');
  };

  it('refuses to boot without a dollar limit', () => {
    expect(refusal({ LLM_GEMINI_PAID: 'true' })).toContain('LLM_DAILY_BUDGET_USD');
    expect(refusal({ LLM_GEMINI_PAID: 'true', LLM_DAILY_BUDGET_USD: '0' })).toContain(
      'LLM_DAILY_BUDGET_USD',
    );
  });

  it.each(['LLM_FALLBACK_MODEL', 'LLM_GEMINI_MODEL_AGENT', 'LLM_GEMINI_MODEL_NARRATE'])(
    'refuses to boot when %s names a model with no paid price',
    (name) => {
      expect(refusal({ ...paid, [name]: 'gemini-3.1-flash-lite' })).toContain(name);
    },
  );

  it('ignores a fallback model that both roles override', () => {
    expect(() =>
      loadEnv({
        ...paid,
        LLM_FALLBACK_MODEL: 'gemini-3.1-flash-lite',
        LLM_GEMINI_MODEL_AGENT: 'gemini-3.5-flash-lite',
        LLM_GEMINI_MODEL_NARRATE: 'gemini-3.5-flash-lite',
      }),
    ).not.toThrow();
  });

  it('asks for neither when the key is free', () => {
    expect(() => loadEnv({ LLM_FALLBACK_MODEL: 'gemini-3.1-flash-lite' })).not.toThrow();
  });
});
