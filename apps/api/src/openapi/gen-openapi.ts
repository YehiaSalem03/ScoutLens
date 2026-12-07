/**
 * Writes the OpenAPI document that `packages/api-client` is generated from.
 * Needs no database: the Nest app is created but never started, and DuckDB opens lazily.
 * Usage: node dist/gen-openapi.js <output.json>
 */
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { buildOpenApiDocument } from './swagger';

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error('usage: gen-openapi <output.json>');
  const app = await NestFactory.create(AppModule.forRoot({ LOG_LEVEL: 'silent' }), {
    logger: false,
  });
  await app.init();
  const doc = buildOpenApiDocument(app);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(resolve(out), `${JSON.stringify(doc, null, 2)}\n`);
  await app.close();
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
