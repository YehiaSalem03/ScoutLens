/**
 * SSE replay: `GET /matches/:id/replay?from&speed&focusPlayer`.
 *
 * Design position (PLAN.md D5, section 7): the stream is stateless and ends with its connection.
 * Three things can end it, and each must clear the clock: the client closing the socket
 * (`close` on the response), the process shutting down (the registry's `closed$`), or the match
 * running out of events. `finalize` then returns the stream's lease. The listener is on the
 * response, not the request: since Node 16 a request's `close` fires once its body is read, which
 * for a GET is immediately, and would end every stream at birth.
 */
import {
  Controller,
  Headers,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Query,
  Req,
  Sse,
  type MessageEvent,
} from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { TUNABLES } from '@scoutlens/shared';
import type { Request } from 'express';
import { concat, finalize, fromEvent, map, merge, of, takeUntil, type Observable } from 'rxjs';
import { StreamRegistry } from '../common/stream-registry';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { replayClock } from './clock';
import { ReplayFrameDto, ReplayParamsDto, ReplayQueryDto } from './replay.schemas';
import { ReplayService } from './replay.service';

/** `Last-Event-ID` is the idx of the last frame the browser received; the next one is wanted. */
const LAST_EVENT_ID = /^\d{1,9}$/;

@ApiTags('matches')
@Controller('matches')
export class ReplayController {
  constructor(
    @Inject(ReplayService) private readonly replay: ReplayService,
    @Inject(StreamRegistry) private readonly streams: StreamRegistry,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  @Sse(':id/replay')
  @ApiProduces('text/event-stream')
  @ApiOkResponse({
    description:
      'A stream of `message` events whose data is a ReplayFrame (the SSE `id` is the frame `idx`), then one `end` event. Close the EventSource on `end`, or it reconnects.',
    type: ReplayFrameDto,
  })
  async stream(
    @Param() params: ReplayParamsDto,
    @Query() query: ReplayQueryDto,
    @Req() req: Request,
    @Headers('last-event-id') lastEventId?: string,
  ): Promise<Observable<MessageEvent>> {
    if (!this.env.REPLAY_ENABLED)
      throw new NotFoundException('Replay is switched off on this deployment.');

    // A reconnecting EventSource resends the original URL, so the header must win over `from`.
    const from =
      lastEventId && LAST_EVENT_ID.test(lastEventId) ? Number(lastEventId) + 1 : query.from;
    const frames = await this.replay.frames({
      matchId: params.id,
      from,
      focusPlayer: query.focusPlayer,
    });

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

    const disconnected$ = req.res ? fromEvent(req.res, 'close') : of();
    const played$ = replayClock(
      frames.map((f) => ({ t_ms: f.t_ms, value: f })),
      {
        speed: query.speed,
        maxGapMs: TUNABLES.replay.maxGapMs.value,
        scheduler: this.replay.scheduler,
      },
    ).pipe(map((f): MessageEvent => ({ id: String(f.idx), data: f })));
    const end: MessageEvent = { type: 'end', data: { last_idx: frames.at(-1)?.idx ?? null } };

    return concat(played$, of(end)).pipe(
      takeUntil(merge(disconnected$, lease.closed$)),
      finalize(() => {
        lease.release();
      }),
    );
  }
}
