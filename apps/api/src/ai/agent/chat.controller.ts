import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TUNABLES } from '@scoutlens/shared';
import { ZodResponse } from 'nestjs-zod';
import { AgentService } from './agent.service';
import { ChatRequestDto, ChatResponseDto, type ChatResponse } from './chat.schemas';

const ONE_MINUTE_MS = 60_000;

/**
 * POST /ai/chat. Always HTTP 200 for a well-formed request: AI off, over budget or paused is the
 * normal path and is reported in the body (`available`, `reason`) with a deterministic text
 * (non-negotiable 2). Never cached: the answer depends on a conversation, not on the URL.
 */
@ApiTags('ai')
@Controller('ai')
export class ChatController {
  constructor(@Inject(AgentService) private readonly agent: AgentService) {}

  /** Ask the Scout Desk analyst. It calls read-only tools and answers with placeholders the server fills in. */
  @Post('chat')
  @HttpCode(200)
  @Throttle({ default: { limit: TUNABLES.ai.chatPerMin.value, ttl: ONE_MINUTE_MS } })
  @ZodResponse({ status: 200, type: ChatResponseDto })
  chat(@Body() body: ChatRequestDto): Promise<ChatResponse> {
    return this.agent.chat(body);
  }
}
