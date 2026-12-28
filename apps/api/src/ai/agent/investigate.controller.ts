import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TUNABLES } from '@scoutlens/shared';
import type { Request, Response } from 'express';
import { AiQuestion, modelLimit } from '../../common/rate-limits';
import { StreamRegistry } from '../../common/stream-registry';
import { TeamsService } from '../../teams/teams.service';
import { InvestigateRequestDto, type InvestigateEvent } from './investigate.schemas';
import { InvestigateService } from './investigate.service';
import { streamNdjson } from './ndjson-stream';

const ONE_MINUTE_MS = 60_000;
/** One investigation per address at a time: it makes up to seven sequential model calls. */
const MAX_STREAMS_PER_IP = TUNABLES.ai.investigateConcurrency.value;

/**
 * POST /ai/investigate: newline-delimited JSON (`application/x-ndjson`), one event per line.
 *
 * Why NDJSON over POST and not SSE: the request has a body, and an investigation is one answer
 * with progress, not an open-ended feed that should auto-reconnect (EventSource would re-run the
 * model calls). The team is checked BEFORE the stream starts so an unknown id is a plain 404
 * rather than a 200 whose first line is an error. After the headers are sent every outcome,
 * including AI being off, is an event in the stream.
 */
@ApiTags('ai')
@Controller('ai')
export class InvestigateController {
  constructor(
    @Inject(InvestigateService) private readonly investigate: InvestigateService,
    @Inject(TeamsService) private readonly teams: TeamsService,
    @Inject(StreamRegistry) private readonly streams: StreamRegistry,
  ) {}

  @Post('investigate')
  @AiQuestion()
  @HttpCode(200)
  @Throttle({
    default: { limit: modelLimit(TUNABLES.ai.investigatePerMin.value), ttl: ONE_MINUTE_MS },
  })
  @ApiOkResponse({
    description:
      'NDJSON stream. Events: {type:"start"}, {type:"step", n, tool, handle, ok, note} per tool call, then one {type:"answer", response} (same shape as POST /ai/chat) or {type:"error", message}.',
    content: { 'application/x-ndjson': { schema: { type: 'string' } } },
  })
  async run(
    @Body() body: InvestigateRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await this.teams.header(body.team_id, body.comp);

    await streamNdjson<InvestigateEvent>(
      this.streams,
      {
        kind: 'investigate',
        maxPerIp: MAX_STREAMS_PER_IP,
        busy: 'An investigation is already running from this address.',
      },
      req,
      res,
      (emit, isGone) => this.investigate.run(body, emit, isGone),
    );
  }
}
