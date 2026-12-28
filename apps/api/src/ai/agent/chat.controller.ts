import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TUNABLES } from '@scoutlens/shared';
import type { Request, Response } from 'express';
import { ZodResponse } from 'nestjs-zod';
import { AiQuestion, modelLimit } from '../../common/rate-limits';
import { StreamRegistry } from '../../common/stream-registry';
import { AgentService } from './agent.service';
import { streamNdjson } from './ndjson-stream';
import { ChatRequestDto, ChatResponseDto, type ChatEvent, type ChatResponse } from './chat.schemas';

const ONE_MINUTE_MS = 60_000;
/** One streamed turn per address at a time: a turn makes several sequential model calls. */
const MAX_STREAMS_PER_IP = TUNABLES.ai.chatStreamConcurrency.value;

/**
 * POST /ai/chat. Always HTTP 200 for a well-formed request: AI off, over budget or paused is the
 * normal path and is reported in the body (`available`, `reason`) with a deterministic text
 * (degradation is the normal path). Never cached: the answer depends on a conversation, not on the URL.
 */
@ApiTags('ai')
@Controller('ai')
export class ChatController {
  constructor(
    @Inject(AgentService) private readonly agent: AgentService,
    @Inject(StreamRegistry) private readonly streams: StreamRegistry,
  ) {}

  /** Ask the Scout Desk analyst. It calls read-only tools and every figure in its answer is checked. */
  @Post('chat')
  @AiQuestion()
  @HttpCode(200)
  @Throttle({ default: { limit: modelLimit(TUNABLES.ai.chatPerMin.value), ttl: ONE_MINUTE_MS } })
  @ZodResponse({ status: 200, type: ChatResponseDto })
  chat(@Body() body: ChatRequestDto): Promise<ChatResponse> {
    return this.agent.chat(body);
  }

  /**
   * The same turn as `POST /ai/chat`, as newline-delimited JSON so the panel can show each tool
   * call as it happens. Same request body; the final `answer` event carries the full, already
   * validated ChatResponse, so nothing the model wrote is shown before the grounding gates.
   * Mirrors POST /ai/investigate: a lease per address, and a closed connection stops the loop.
   */
  @Post('chat/stream')
  @AiQuestion()
  @HttpCode(200)
  @Throttle({
    default: { limit: modelLimit(TUNABLES.ai.chatStreamPerMin.value), ttl: ONE_MINUTE_MS },
  })
  @ApiOkResponse({
    description:
      'NDJSON stream. Events: {type:"start"}, {type:"step", n, tool, handle, ok, note} per tool call, {type:"writing"}, then one {type:"answer", response} (same shape as POST /ai/chat) or {type:"error", message}.',
    content: { 'application/x-ndjson': { schema: { type: 'string' } } },
  })
  async chatStream(
    @Body() body: ChatRequestDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    await streamNdjson<ChatEvent>(
      this.streams,
      {
        kind: 'chat',
        maxPerIp: MAX_STREAMS_PER_IP,
        busy: 'A chat answer is already being written for this address.',
      },
      req,
      res,
      (emit, isGone) => this.agent.chatStream(body, emit, isGone),
    );
  }
}
