import { Module } from '@nestjs/common';
import { BallSpeedModule } from '../ball-speed/ball-speed.module';
import { CompareController } from './compare.controller';
import { CompareService } from './compare.service';

@Module({
  imports: [BallSpeedModule],
  controllers: [CompareController],
  providers: [CompareService],
  exports: [CompareService],
})
export class CompareModule {}
