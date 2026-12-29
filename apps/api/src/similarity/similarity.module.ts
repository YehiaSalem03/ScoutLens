import { Module } from '@nestjs/common';
import { BallSpeedModule } from '../ball-speed/ball-speed.module';
import { SimilarityController } from './similarity.controller';
import { SimilarityService } from './similarity.service';

@Module({
  imports: [BallSpeedModule],
  controllers: [SimilarityController],
  providers: [SimilarityService],
  exports: [SimilarityService],
})
export class SimilarityModule {}
