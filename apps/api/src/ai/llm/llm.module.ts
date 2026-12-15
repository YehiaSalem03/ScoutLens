import { Logger, Module } from '@nestjs/common';
import { APP_CONFIG } from '../../config/config.module';
import type { Env } from '../../config/env';
import { llmConfigFromEnv, slotsOf, type LlmConfig } from './config';
import { LlmClient } from './llm-client';
import { UsageLedger } from './usage-ledger';

export const LLM_CONFIG = Symbol('LLM_CONFIG');

/**
 * Wires the LLM layer from the validated Env. Failure prevented: a key leaking into logs
 * (only provider ids and model names are ever logged) and a ledger problem stopping boot.
 */
@Module({
  providers: [
    { provide: LLM_CONFIG, inject: [APP_CONFIG], useFactory: (env: Env) => llmConfigFromEnv(env) },
    {
      provide: UsageLedger,
      inject: [LLM_CONFIG],
      useFactory: (cfg: LlmConfig) => {
        const log = new Logger('LlmLedger');
        return new UsageLedger({
          dir: cfg.ledgerDir,
          limits: cfg.limits,
          slots: cfg.providers.flatMap((p) => slotsOf(p).map((k) => k.slot)),
          stopFraction: cfg.stopFraction,
          dailyBudgetUsd: cfg.dailyBudgetUsd,
          warn: (m) => log.warn(m),
        });
      },
    },
    {
      provide: LlmClient,
      inject: [LLM_CONFIG, UsageLedger],
      useFactory: (config: LlmConfig, ledger: UsageLedger) => {
        const log = new Logger('LlmClient');
        return new LlmClient({ config, ledger, logger: { warn: (m) => log.warn(m) } });
      },
    },
  ],
  exports: [LLM_CONFIG, UsageLedger, LlmClient],
})
export class LlmModule {}
