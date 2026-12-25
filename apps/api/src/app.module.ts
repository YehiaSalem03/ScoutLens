import { randomUUID } from 'node:crypto';
import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE, Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import { ResponseCacheInterceptor } from './cache/response-cache.interceptor';
import { AgentModule } from './ai/agent/agent.module';
import { AiStatusModule } from './ai/ai-status.module';
import { NarrationModule } from './ai/narration/narration.module';
import { SearchIntentModule } from './ai/search-intent/search-intent.module';
import { StreamsModule } from './common/stream-registry';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { PublicDemoGuard } from './common/public-demo.guard';
import { throttlerOptions } from './common/rate-limits';
import { APP_CONFIG, ConfigModule } from './config/config.module';
import type { Env } from './config/env';
import { DataModule } from './data/data.module';
import { HealthModule } from './health/health.module';
import { MatchesModule } from './matches/matches.module';
import { MetaModule } from './meta/meta.module';
import { MomentsModule } from './moments/moments.module';
import { CaseStudyModule } from './case-study/case-study.module';
import { CompareModule } from './compare/compare.module';
import { PlayersModule } from './players/players.module';
import { ReplayModule } from './replay/replay.module';
import { RolesModule } from './roles/roles.module';
import { SimilarityModule } from './similarity/similarity.module';
import { SearchModule } from './search/search.module';
import { SquadLabModule } from './squad-lab/squad-lab.module';
import { TeamsModule } from './teams/teams.module';

/** Caller-supplied ids are echoed back, so accept only a short safe token (no log or header injection). */
const REQUEST_ID_PATTERN = /^[\w.-]{1,64}$/;

@Module({})
export class AppModule {
  /** `env` is raw strings (process.env) or an already-parsed Env; see ConfigModule. */
  static forRoot(env: Record<string, string | undefined> | Env): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(env),
        LoggerModule.forRootAsync({
          inject: [APP_CONFIG],
          useFactory: (cfg: Env) => ({
            pinoHttp: {
              level: cfg.LOG_LEVEL,
              genReqId: (req, res) => {
                const incoming = req.headers['x-request-id'];
                const id =
                  typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming)
                    ? incoming
                    : randomUUID();
                res.setHeader('x-request-id', id);
                return id;
              },
              redact: ['req.headers.authorization', 'req.headers.cookie'],
              // Probes would otherwise drown real traffic in the log.
              autoLogging: { ignore: (req) => req.url === '/health' },
            },
          }),
        }),
        ThrottlerModule.forRootAsync({
          inject: [APP_CONFIG, Reflector],
          useFactory: throttlerOptions,
        }),
        DataModule,
        StreamsModule,
        AiStatusModule,
        NarrationModule,
        AgentModule,
        SearchIntentModule,
        HealthModule,
        MetaModule,
        SearchModule,
        // After SearchModule: `/players/search` must be registered before `/players/:id`.
        PlayersModule,
        SimilarityModule,
        CompareModule,
        RolesModule,
        TeamsModule,
        SquadLabModule,
        MatchesModule,
        ReplayModule,
        MomentsModule,
        CaseStudyModule,
      ],
      providers: [
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        // Guards run in this order: a switched-off demo refuses before anything is counted.
        { provide: APP_GUARD, useClass: PublicDemoGuard },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        // Order matters: the cache is outermost so it stores the already-serialised body.
        { provide: APP_INTERCEPTOR, useClass: ResponseCacheInterceptor },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
      ],
    };
  }
}
