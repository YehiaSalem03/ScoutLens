import { Module } from '@nestjs/common';
import { CompareModule } from '../../compare/compare.module';
import { PlayersModule } from '../../players/players.module';
import { SearchModule } from '../../search/search.module';
import { SimilarityModule } from '../../similarity/similarity.module';
import { SquadLabModule } from '../../squad-lab/squad-lab.module';
import { TeamsModule } from '../../teams/teams.module';
import { LlmModule } from '../llm/llm.module';
import { NarrationModule } from '../narration/narration.module';
import { AgentService } from './agent.service';
import { ChatController } from './chat.controller';

@Module({
  imports: [LlmModule, NarrationModule, SearchModule, PlayersModule, CompareModule, SimilarityModule, TeamsModule, SquadLabModule],
  controllers: [ChatController],
  providers: [AgentService],
  exports: [AgentService],
})
export class AgentModule {}
