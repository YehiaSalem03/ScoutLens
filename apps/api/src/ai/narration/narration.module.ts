import { Module } from '@nestjs/common';
import { PlayersModule } from '../../players/players.module';
import { TeamsModule } from '../../teams/teams.module';
import { AiWhyService } from '../ai-why.service';
import { LlmModule } from '../llm/llm.module';
import { CardAiService } from './card-ai.service';
import { KnownNamesService } from './known-names.service';
import { NarrationController } from './narration.controller';

@Module({
  imports: [LlmModule, PlayersModule, TeamsModule],
  controllers: [NarrationController],
  providers: [CardAiService, AiWhyService, KnownNamesService],
  exports: [CardAiService, AiWhyService, KnownNamesService],
})
export class NarrationModule {}
