import { Module } from '@nestjs/common';
import { CompareModule } from '../../compare/compare.module';
import { MatchesModule } from '../../matches/matches.module';
import { PlayersModule } from '../../players/players.module';
import { SearchModule } from '../../search/search.module';
import { SimilarityModule } from '../../similarity/similarity.module';
import { SquadLabModule } from '../../squad-lab/squad-lab.module';
import { TeamsModule } from '../../teams/teams.module';
import { LlmModule } from '../llm/llm.module';
import { NarrationModule } from '../narration/narration.module';
import { AgentService } from './agent.service';
import { ChatController } from './chat.controller';
import { ScoutDataService } from './data/scout-data.service';
import { InvestigateController } from './investigate.controller';
import { InvestigateService } from './investigate.service';

@Module({
  imports: [
    LlmModule,
    NarrationModule,
    SearchModule,
    PlayersModule,
    CompareModule,
    SimilarityModule,
    TeamsModule,
    SquadLabModule,
    MatchesModule,
  ],
  controllers: [ChatController, InvestigateController],
  providers: [AgentService, InvestigateService, ScoutDataService],
  exports: [AgentService, ScoutDataService],
})
export class AgentModule {}
