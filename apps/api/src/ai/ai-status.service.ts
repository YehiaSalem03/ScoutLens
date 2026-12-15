import { Inject, Injectable } from '@nestjs/common';
import type { AiStatus } from './ai-status.schemas';
import { slotsOf, type LlmConfig } from './llm/config';
import { LlmClient } from './llm/llm-client';
import { LLM_CONFIG } from './llm/llm.module';
import { UsageLedger } from './llm/usage-ledger';

/** Read-only view of the AI layer for /ai/status and /health. Cheap: no provider call. */
@Injectable()
export class AiStatusService {
  constructor(
    @Inject(LLM_CONFIG) private readonly config: LlmConfig,
    @Inject(LlmClient) private readonly client: LlmClient,
    @Inject(UsageLedger) private readonly ledger: UsageLedger,
  ) {}

  status(): AiStatus {
    const avail = this.client.availability();
    const snap = this.ledger.snapshot();
    return {
      enabled: this.config.enabled,
      configured: this.config.providers.length > 0,
      available: avail.available,
      reason: avail.reason,
      providers: this.config.providers.map((p) => {
        const day = snap.providers[p.id];
        const reopens = this.client.breakerReopensAt(p.id);
        const state = this.client.breakerState(p.id);
        return {
          id: p.id,
          models: p.models,
          circuit: state,
          reopens_at: state === 'open' && reopens !== null ? new Date(reopens).toISOString() : null,
          requests_today: day.requests,
          request_stop: day.requestStop,
          tokens_today: day.tokens,
          // 0 = no token gate (Gemini is gated on requests, not tokens)
          token_stop: day.tokenStop ?? 0,
          within_budget: slotsOf(p).some((k) => this.ledger.hasBudget(k.slot)),
        };
      }),
      usage: {
        day: snap.day,
        calls: snap.calls,
        tokens: snap.tokens,
        spend_usd: snap.spendUsd,
        budget_usd: snap.budgetUsd,
        ledger: snap.persistence,
      },
    };
  }
}
