import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { TUNABLES } from '@scoutlens/shared';
import { ZodResponse } from 'nestjs-zod';
import { AiQuestion } from '../../common/rate-limits';
import { AiWhyService } from '../ai-why.service';
import { CardAiService } from './card-ai.service';
import {
  NarrateRequestDto,
  NarrationResultDto,
  WhyRequestDto,
  type NarrationResult,
} from './narration.schemas';

const ONE_MINUTE_MS = 60_000;

/**
 * POST /ai/narrate and POST /ai/why. Always HTTP 200: an AI that is off, over budget or paused is
 * the normal path and is reported in the body (`available`, `reason`) with deterministic text, never
 * as an error status (degradation is the normal path). Not cached by the HTTP layer; the pipeline has its own
 * hash-keyed cache and the response is not a pure function of the URL.
 */
@ApiTags('ai')
@Controller('ai')
export class NarrationController {
  constructor(
    @Inject(CardAiService) private readonly cards: CardAiService,
    @Inject(AiWhyService) private readonly why: AiWhyService,
  ) {}

  /** Commentary for one card, written by a model around placeholders, or the card's computed insight. */
  @Post('narrate')
  @HttpCode(200)
  @Throttle({ default: { limit: TUNABLES.ai.narratePerMin.value, ttl: ONE_MINUTE_MS } })
  @ZodResponse({ status: 200, type: NarrationResultDto })
  narrate(@Body() body: NarrateRequestDto): Promise<NarrationResult> {
    return this.cards.generate({ feature: 'narration', ref: body });
  }

  /** Why a card looks the way it does, answered from its own contributors. */
  @Post('why')
  @AiQuestion()
  @HttpCode(200)
  @Throttle({ default: { limit: TUNABLES.ai.whyPerMin.value, ttl: ONE_MINUTE_MS } })
  @ZodResponse({ status: 200, type: NarrationResultDto })
  askWhy(@Body() body: WhyRequestDto): Promise<NarrationResult> {
    const { question, ...ref } = body;
    return this.why.ask(ref, question);
  }
}
