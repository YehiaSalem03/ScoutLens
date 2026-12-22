import { Controller, Get, Inject, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { AiStatusService } from '../ai/ai-status.service';
import { AlwaysOn } from '../common/public-demo.guard';
import { DuckDbService } from '../data/duckdb.service';
import { HealthDto, type healthSchema } from './health.schemas';
import type { z } from 'zod';

@ApiTags('ops')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(APP_CONFIG) private readonly env: Env,
    @Inject(AiStatusService) private readonly ai: AiStatusService,
  ) {}

  /** Liveness and readiness in one: 200 only when the database answers and has a data_version. */
  @Get()
  @SkipThrottle()
  @AlwaysOn()
  @ZodResponse({ status: 200, type: HealthDto })
  async health(@Res({ passthrough: true }) res: Response): Promise<z.infer<typeof healthSchema>> {
    let dataVersion: string | null = null;
    let duckdb: 'ok' | 'fail' = 'ok';
    let versionCheck: 'ok' | 'fail' = 'ok';
    try {
      dataVersion = await this.duck.withConnection(async (db) => {
        const [row] = await db.all<{ data_version: string | null }>(
          'SELECT data_version FROM meta LIMIT 1',
        );
        return row?.data_version ?? null;
      });
      if (!dataVersion) versionCheck = 'fail';
    } catch {
      duckdb = 'fail';
      versionCheck = 'fail';
    }
    const ok = duckdb === 'ok' && versionCheck === 'ok';
    if (!ok) res.status(503);
    return {
      status: ok ? 'ok' : 'error',
      checks: { duckdb, data_version: versionCheck },
      data_version: dataVersion,
      scope: this.env.DATA_SCOPE,
      uptime_s: Math.round(process.uptime()),
      llm: this.llmSummary(),
    };
  }
  private llmSummary(): z.infer<typeof healthSchema>['llm'] {
    const s = this.ai.status();
    return {
      status: !s.enabled
        ? 'disabled'
        : !s.configured
          ? 'not_configured'
          : s.available
            ? 'ok'
            : 'unavailable',
      calls_today: s.usage.calls,
      spend_usd: s.usage.spend_usd,
      budget_usd: s.usage.budget_usd,
      reason: s.reason,
    };
  }
}
