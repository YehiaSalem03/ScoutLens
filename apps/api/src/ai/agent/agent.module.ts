import { Module, RequestMethod, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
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
import { SavedAnswerMiddleware, SavedAnswers } from './answer-store';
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
  providers: [AgentService, InvestigateService, ScoutDataService, SavedAnswers],
  exports: [AgentService, ScoutDataService, SavedAnswers],
})
export class AgentModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(SavedAnswerMiddleware)
      .forRoutes(
        { path: 'ai/chat', method: RequestMethod.POST },
        { path: 'ai/chat/stream', method: RequestMethod.POST },
        { path: 'ai/investigate', method: RequestMethod.POST },
      );
  }
}
