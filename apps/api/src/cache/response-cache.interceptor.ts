/**
 * Response cache: in-memory LRU plus ETag.
 *
 * Design position (PLAN.md D14): data is read-only and `data_version` changes only on redeploy,
 * so one instance needs no Redis. The key is `${dataVersion}:${path}:${hash(query)}`, so a
 * redeploy invalidates everything by construction, and the ETag `"<data_version>-<hash>"` lets a
 * client revalidate for free. Only successful bodies are cached; an error is never stored.
 */
import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { LRUCache } from 'lru-cache';
import { of, tap, type Observable } from 'rxjs';
import { NotModifiedException } from '../common/not-modified';
import { DataVersionService } from '../data/data-version.service';
import { CACHE_META, type CacheMeta } from './cache.decorators';

/** Entry count cap. */
const MAX_ENTRIES = 500;
/** Byte cap on cached bodies (JSON length), so a few large pitch cards cannot exhaust the heap. */
const MAX_BYTES = 64 * 1024 * 1024;
/** Serve stale for a day while revalidating: the data cannot change within a data_version. */
const STALE_WHILE_REVALIDATE_SECONDS = 86_400;

@Injectable()
export class ResponseCacheInterceptor implements NestInterceptor {
  private readonly lru = new LRUCache<string, { body: unknown }>({
    max: MAX_ENTRIES,
    maxSize: MAX_BYTES,
    sizeCalculation: (v) => Math.max(1, JSON.stringify(v.body)?.length ?? 1),
  });

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DataVersionService) private readonly dataVersion: DataVersionService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const meta = this.reflector.get<CacheMeta | undefined>(CACHE_META, context.getHandler());

    if (!meta || req.method !== 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      return next.handle();
    }

    const dv = await this.dataVersion.get();
    const hash = createHash('sha1')
      .update(`${req.path}?${canonicalQuery(req.query)}`)
      .digest('hex')
      .slice(0, 16);
    const etag = `"${dv}-${hash}"`;
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      `public, max-age=${meta.maxAgeSeconds}, stale-while-revalidate=${STALE_WHILE_REVALIDATE_SECONDS}`,
    );
    res.setHeader('Vary', 'Origin');

    const ifNoneMatch = req.headers['if-none-match'];
    if (
      typeof ifNoneMatch === 'string' &&
      ifNoneMatch.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)
    ) {
      throw new NotModifiedException();
    }

    const key = `${dv}:${req.path}:${hash}`;
    const hit = this.lru.get(key);
    if (hit) {
      res.setHeader('X-Cache', 'HIT');
      return of(hit.body);
    }
    res.setHeader('X-Cache', 'MISS');
    return next.handle().pipe(tap((body) => this.lru.set(key, { body })));
  }
}

/** Order-independent query string, so `?a=1&b=2` and `?b=2&a=1` share one entry. */
function canonicalQuery(query: Request['query']): string {
  return Object.entries(query)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join('&');
}
