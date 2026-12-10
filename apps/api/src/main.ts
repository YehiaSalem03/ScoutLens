import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { EnvError, loadEnv } from './config/env';
import { DuckDbService } from './data/duckdb.service';

/**
 * Loads `.env` when present. Done here rather than with `node --env-file-if-exists`, because Node
 * prints ".env not found" to the console for a missing file; a missing file is normal (production
 * sets real variables), so it is reported at debug level through the app logger instead.
 */
function loadDotEnv(): boolean {
  try {
    process.loadEnvFile('.env');
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}

async function bootstrap(): Promise<void> {
  const dotEnvLoaded = loadDotEnv();
  const env = loadEnv(process.env);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    bufferLogs: true,
  });
  configureApp(app, env);
  new Logger('Bootstrap').debug(
    dotEnvLoaded ? 'Loaded .env' : '.env not found; continuing with the process environment',
  );
  // Fail at boot, not on the first request, when the database is missing.
  await app.get(DuckDbService).ready();
  await app.listen(env.PORT, env.HOST);
}

bootstrap().catch((err: unknown) => {
  console.error(err instanceof EnvError ? err.message : err);
  process.exit(1);
});
