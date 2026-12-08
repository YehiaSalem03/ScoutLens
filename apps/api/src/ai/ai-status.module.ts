import { Module } from '@nestjs/common';
import { AiStatusController } from './ai-status.controller';
import { AiStatusService } from './ai-status.service';
import { LlmModule } from './llm/llm.module';

@Module({
  imports: [LlmModule],
  controllers: [AiStatusController],
  providers: [AiStatusService],
  exports: [AiStatusService, LlmModule],
})
export class AiStatusModule {}
