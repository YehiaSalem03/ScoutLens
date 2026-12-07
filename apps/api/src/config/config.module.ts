import { Global, Module, type DynamicModule } from '@nestjs/common';
import { loadEnv, type Env } from './env';

/** Injection token for the validated environment. */
export const APP_CONFIG = Symbol('APP_CONFIG');

@Global()
@Module({})
export class ConfigModule {
  /** `source` is injectable so tests build an app against any environment without touching process.env. */
  static forRoot(source: Record<string, string | undefined> | Env): DynamicModule {
    // An already-parsed Env passes through loadEnv again harmlessly only if every value is a string,
    // so callers hand over raw strings or a parsed Env but never a mix.
    const env = isParsed(source) ? source : loadEnv(source);
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useValue: env }],
      exports: [APP_CONFIG],
    };
  }
}

function isParsed(source: Record<string, unknown>): source is Env {
  return typeof source['PORT'] === 'number' && typeof source['TRUST_PROXY'] === 'boolean';
}
