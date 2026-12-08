import { Module } from '@nestjs/common';
import { MetaModule } from '../meta/meta.module';
import { SimilarityModule } from '../similarity/similarity.module';
import { PlayersController } from './players.controller';
import { PlayersService } from './players.service';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';

@Module({
  imports: [MetaModule, SimilarityModule],
  controllers: [PlayersController, ReportController],
  providers: [PlayersService, ReportService],
  exports: [PlayersService],
})
export class PlayersModule {}
