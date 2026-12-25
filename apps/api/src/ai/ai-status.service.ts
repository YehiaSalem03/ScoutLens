import { Inject, Injectable } from '@nestjs/common';
import type { AiStatus } from './ai-status.schemas';
import { slotsOf, type LlmConfig } from './llm/config';
import { LlmClient } from './llm/llm-client';
import { LLM_CONFIG } from './llm/llm.module';
import { laneId, modelKey, type LlmRole, type ModelRef } from './llm/types';
import { UsageLedger, type UsageSnapshot } from './llm/usage-ledger';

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
      models: (['lookup', 'write', 'narrate'] as const).flatMap((role) =>
        this.config.models[role].map((ref) => this.modelStatus(role, ref, snap)),
      ),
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

  private modelStatus(
    role: LlmRole,
    ref: ModelRef,
    snap: UsageSnapshot,
  ): AiStatus['models'][number] {
    const provider = this.config.providers.find((p) => p.id === ref.provider);
    const slots = provider ? slotsOf(provider).map((k) => k.slot) : [];
    let requests = 0;
    let tokens = 0;
    let left = 0;
    for (const slot of slots) {
      const lane = snap.lanes[laneId(slot, ref.model)];
      requests += lane?.requests ?? 0;
      tokens += lane?.tokens ?? 0;
      // A key the provider has called spent has nothing left, whatever the local count says.
      if (!this.client.spentForDay(slot, ref.model)) {
        left += Math.max(0, (lane?.requestStop ?? 0) - (lane?.requests ?? 0));
      }
    }
    const id = modelKey(ref);
    const state = this.client.breakerState(id);
    const reopens = this.client.breakerReopensAt(id);
    return {
      role,
      provider: ref.provider,
      model: ref.model,
      keys: slots.length,
      requests_today: requests,
      requests_left: left,
      tokens_today: tokens,
      circuit: state,
      reopens_at: state === 'open' && reopens !== null ? new Date(reopens).toISOString() : null,
    };
  }
}
