/**
 * Moments show single events, so `REPLAY_ENABLED=false` switches them off with the replay.
 *
 * Design position: a guard, not a check in the handler, because guards run before the response
 * cache. A check in the handler would be skipped by a cache hit, and a browser revalidating its
 * copy would be told 304 and keep showing it.
 */
import { Inject, Injectable, NotFoundException, type CanActivate } from '@nestjs/common';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';

@Injectable()
export class MomentsGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly env: Env) {}

  canActivate(): boolean {
    if (!this.env.REPLAY_ENABLED)
      throw new NotFoundException('Match moments are switched off on this deployment.');
    return true;
  }
}
