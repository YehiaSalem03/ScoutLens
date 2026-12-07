import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { loadEnv } from '../src/config/env';
import { DATA_DIR } from './paths';

/** A fully configured app on the fixture database, the same wiring as main.ts minus `listen`. */
export async function createTestApp(
  overrides: Record<string, string> = {},
): Promise<INestApplication> {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATA_DIR,
    DATA_SCOPE: 'fixture',
    LOG_LEVEL: 'silent',
    ...overrides,
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] }).compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  configureApp(app, env);
  await app.init();
  return app;
}
