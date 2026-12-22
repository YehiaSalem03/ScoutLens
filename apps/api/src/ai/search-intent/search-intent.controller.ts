import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TUNABLES } from '@scoutlens/shared';
import { ZodResponse } from 'nestjs-zod';
import { AiQuestion } from '../../common/rate-limits';
import { SearchIntentService } from './search-intent.service';
import {
  SearchIntentRequestDto,
  SearchIntentResponseDto,
  type SearchIntentResponse,
} from './search-intent.schemas';

const ONE_MINUTE_MS = 60_000;

/**
 * POST /ai/search-intent. Always HTTP 200: the AI being off is the normal path and is reported in
 * the body (`available`, `source: "rules"`), never as an error status. The response is a pure
 * function of the text, so nothing here is cached by the HTTP layer; the service has its own cache.
 */
@ApiTags('ai')
@Controller('ai')
export class SearchIntentController {
  constructor(@Inject(SearchIntentService) private readonly intent: SearchIntentService) {}

  /** Reads a short description of a player into search filters. */
  @Post('search-intent')
  @AiQuestion()
  @HttpCode(200)
  @Throttle({ default: { limit: TUNABLES.ai.searchIntentPerMin.value, ttl: ONE_MINUTE_MS } })
  @ZodResponse({ status: 200, type: SearchIntentResponseDto })
  resolve(@Body() body: SearchIntentRequestDto): Promise<SearchIntentResponse> {
    return this.intent.resolve(body);
  }
}
