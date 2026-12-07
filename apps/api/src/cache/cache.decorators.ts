import { SetMetadata } from '@nestjs/common';

export const CACHE_META = 'scoutlens:cache';

export interface CacheMeta {
  /** Browser/CDN freshness in seconds (`max-age`). */
  maxAgeSeconds: number;
}

/**
 * Marks a GET route's response as immutable per `data_version`: it is held in the in-process LRU
 * and sent with an ETag and `Cache-Control: public`. Routes without this decorator are `no-store`
 * (the safe default: a new route must opt in to being cached).
 */
export const CachePerDataVersion = (maxAgeSeconds = 300) =>
  SetMetadata<string, CacheMeta>(CACHE_META, { maxAgeSeconds });
