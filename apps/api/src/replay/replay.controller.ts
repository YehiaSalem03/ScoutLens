/**
 * SSE replay: `GET /matches/:id/replay?from&speed`.
 *
 * Design position (PLAN.md D5, section 7): the stream is stateless and ends with its connection.
 * Three things can end it, and each must clear the clock: the client closing the socket
 * (`close` on the response), the process shutting down (the registry's `closed$`), or the match
 * running out of events. The listener is on the response, not the request: since Node 16 a
 * request's `close` fires once its body is read, which for a GET is immediately, and would end
 * every stream at birth.
 *
 * Every refusal, the match load and the stream's lease belong to `ReplayGuard`, which also returns
 * the lease when the response closes. By the time this handler runs the answer is a stream.
 */
import {
  Controller,
  Headers,
  Inject,
  Param,
  Query,
  Req,
  Sse,
  UseGuards,
  type MessageEvent,
} from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiTags } from '@nestjs/swagger';
import { TUNABLES } from '@scoutlens/shared';
import { concat, fromEvent, map, merge, of, takeUntil, type Observable } from 'rxjs';
import { replayClock } from './clock';
import { ReplayGuard, type ReplayHttpRequest } from './replay.guard';
import { ReplayFrameDto, ReplayParamsDto, ReplayQueryDto } from './replay.schemas';
import { ReplayService } from './replay.service';

/** `Last-Event-ID` is the idx of the last frame the browser received; the next one is wanted. */
const LAST_EVENT_ID = /^\d{1,9}$/;

@ApiTags('matches')
@Controller('matches')
export class ReplayController {
  constructor(@Inject(ReplayService) private readonly replay: ReplayService) {}

  @Sse(':id/replay')
  @UseGuards(ReplayGuard)
  @ApiProduces('text/event-stream')
  @ApiOkResponse({
    description:
      'A stream of `message` events whose data is a ReplayFrame (the SSE `id` is the frame `idx`), then one `end` event. Close the EventSource on `end`, or it reconnects.',
    type: ReplayFrameDto,
  })
  stream(
    // The guard reads the id; declared here so it is validated and appears in the OpenAPI document.
    @Param() _params: ReplayParamsDto,
    @Query() query: ReplayQueryDto,
    @Req() req: ReplayHttpRequest,
    @Headers('last-event-id') lastEventId?: string,
  ): Observable<MessageEvent> {
    const { match, closed$ } = req.replay!;
    // A reconnecting EventSource resends the original URL, so the header must win over `from`.
    const from =
      lastEventId && LAST_EVENT_ID.test(lastEventId) ? Number(lastEventId) + 1 : query.from;
    const frames = this.replay.frames(match, from);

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

    return concat(played$, of(end)).pipe(takeUntil(merge(disconnected$, closed$)));
  }
}
