import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './test-app';

interface Route {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  path: string;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** Every route the app really registered, so a route added later is covered without editing this. */
function registeredRoutes(app: INestApplication): Route[] {
  const express = (app as NestExpressApplication).getHttpAdapter().getInstance() as {
    router: { stack: Layer[] };
  };
  return express.router.stack.flatMap(({ route }) =>
    // The catch-all is where the request logger is mounted, not a route.
    route && route.path !== '/{*splat}'
      ? Object.keys(route.methods).map((method) => ({
          method: method as Route['method'],
          path: route.path,
        }))
      : [],
  );
}

/** How many operations the committed contract lists: a floor, so the walk cannot silently shrink. */
function contractOperations(): number {
  const file = fileURLToPath(
    new URL('../../../packages/api-client/openapi.json', import.meta.url),
  );
  const { paths } = JSON.parse(readFileSync(file, 'utf8')) as { paths: Record<string, object> };
  return Object.values(paths).reduce((n, operations) => n + Object.keys(operations).length, 0);
}

const concrete = (path: string): string => path.replace(':kind', 'shots').replace(/:\w+/g, '1');

describe('PUBLIC_DEMO=false', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp({ PUBLIC_DEMO: 'false', AI_ENABLED: '1' });
  });
  afterAll(async () => {
    await app.close();
  });

  it('refuses every registered route but /health with a 451 that carries no data', async () => {
    const routes = registeredRoutes(app).filter((r) => r.path !== '/health');
    // Guards against the walk silently finding nothing; /health is the one left out.
    expect(routes.length).toBeGreaterThanOrEqual(contractOperations() - 1);
    for (const { method, path } of routes) {
      const label = `${method.toUpperCase()} ${path}`;
      const res = await request(app.getHttpServer())[method](concrete(path)).send({});
      expect({ label, status: res.status }).toEqual({ label, status: 451 });
      expect(Object.keys(res.body as object).sort(), label).toEqual([
        'error',
        'message',
        'requestId',
        'statusCode',
      ]);
      expect(res.headers['cache-control'], label).toBe('no-store');
    }
  });

  it('still answers /health', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });
});

describe('PUBLIC_DEMO by default', () => {
  it('serves data', async () => {
    const app = await createTestApp();
    try {
      await request(app.getHttpServer()).get('/meta').expect(200);
    } finally {
      await app.close();
    }
  });
});
