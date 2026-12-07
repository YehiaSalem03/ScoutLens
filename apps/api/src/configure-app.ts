/**
 * Everything that is configured on the HTTP app rather than in modules, shared by main.ts,
 * the e2e suite and the OpenAPI generator so tests exercise the same security headers, CORS
 * and body limits as production.
 */
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Env } from './config/env';
import { setupSwagger } from './openapi/swagger';

/** Request bodies are tiny (this API is GET-only today); 32 kb leaves room and caps abuse (PLAN.md section 7). */
const BODY_LIMIT = '32kb';

export function configureApp(app: INestApplication, env: Env): void {
  const express = app as NestExpressApplication;
  app.useLogger(app.get(Logger));
  if (env.TRUST_PROXY) express.set('trust proxy', 1);
  express.disable('x-powered-by');

  // Swagger UI needs inline scripts, so /docs gets helmet without a CSP; everything else is strict.
  const strict = helmet();
  const docs = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) =>
    (req.path.startsWith('/docs') ? docs : strict)(req, res, next),
  );

  app.enableCors({
    origin: env.CORS_ORIGINS.split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    methods: ['GET', 'HEAD', 'OPTIONS'],
    exposedHeaders: ['ETag', 'x-request-id'],
    maxAge: 86_400,
  });
  express.useBodyParser('json', { limit: BODY_LIMIT });
  express.useBodyParser('urlencoded', { limit: BODY_LIMIT, extended: false });

  app.enableShutdownHooks();
  if (env.DOCS_ENABLED) setupSwagger(app);
}
