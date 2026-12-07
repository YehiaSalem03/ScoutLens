import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';

/**
 * Pinned, not read from package.json: the generated client is committed and CI fails on drift,
 * so the document must change only when the API does.
 */
const API_VERSION = '0.1.0';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('ScoutLens API')
    .setDescription(
      'Read-only football scouting API over StatsBomb Open Data. Data provided by StatsBomb.',
    )
    .setVersion(API_VERSION)
    .build();
  // cleanupOpenApiDoc turns the zod-derived components into proper $ref schemas.
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config));
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
}
