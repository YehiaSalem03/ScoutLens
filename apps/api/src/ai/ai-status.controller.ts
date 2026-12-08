import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ZodResponse } from 'nestjs-zod';
import { AiStatusDto, type AiStatus } from './ai-status.schemas';
import { AiStatusService } from './ai-status.service';

@ApiTags('ai')
@Controller('ai')
export class AiStatusController {
  constructor(@Inject(AiStatusService) private readonly service: AiStatusService) {}

  /** Whether AI is on, which providers are in the chain, and today's usage against the budget. */
  @Get('status')
  @SkipThrottle()
  @ZodResponse({ status: 200, type: AiStatusDto })
  status(): AiStatus {
    return this.service.status();
  }
}
