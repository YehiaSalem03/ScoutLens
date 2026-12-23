/**
 * Decides whether a replay stream may open, and loads what it will play.
 *
 * Design position: this is a guard, not the start of the handler, because the app's global
 * interceptors make Nest wrap an `@Sse` handler in an Observable at once. Nest then commits the
 * 200 headers on the next macrotask, before a handler's database read is done, and a refusal
 * thrown there arrives as `event: error` on a 200. Guards run before interceptors, so here a
 * refusal still gets its own status: switched off 404, unknown match 404, over the cap 429.
 */
import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Observable } from 'rxjs';
import { StreamRegistry } from '../common/stream-registry';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { replayParamsSchema } from './replay.schemas';
import { ReplayService, type ReplayMatch } from './replay.service';

/** A request that has passed the guard carries the loaded match and the shutdown signal. */
export interface ReplayHttpRequest extends Request {
  replay?: { match: ReplayMatch; closed$: Observable<void> };
}

@Injectable()
export class ReplayGuard implements CanActivate {
  constructor(
    @Inject(ReplayService) private readonly replay: ReplayService,
    @Inject(StreamRegistry) private readonly streams: StreamRegistry,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.env.REPLAY_ENABLED)
      throw new NotFoundException('Replay is switched off on this deployment.');

    const req = context.switchToHttp().getRequest<ReplayHttpRequest>();
    const params = replayParamsSchema.safeParse(req.params);
    // A bad id is the validation pipe's to answer, with its field-level 400.
    if (!params.success) return true;

    // Listening starts before the load, so a client that leaves during it is not missed. The
    // socket check below covers one that had already left before this guard ran.
    let gone = false;
    let release = (): void => undefined;
    context
      .switchToHttp()
      .getResponse<Response>()
      .once('close', () => {
        gone = true;
        release();
      });

    const match = await this.replay.load(params.data.id);
    const lease = this.streams.acquire(
      'replay',
      req.ip ?? 'unknown',
      this.env.REPLAY_MAX_STREAMS_PER_IP,
    );
    if (!lease) {
      throw new HttpException(
        `At most ${this.env.REPLAY_MAX_STREAMS_PER_IP} replays can run at once from one address.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    release = () => {
      lease.release();
    };
    if (gone || req.socket.destroyed) release();

    req.replay = { match, closed$: lease.closed$ };
    return true;
  }
}
