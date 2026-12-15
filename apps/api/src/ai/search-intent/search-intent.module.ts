import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module';
import { SearchIntentController } from './search-intent.controller';
import { SearchIntentService } from './search-intent.service';

@Module({
  imports: [LlmModule],
  controllers: [SearchIntentController],
  providers: [SearchIntentService],
})
export class SearchIntentModule {}
