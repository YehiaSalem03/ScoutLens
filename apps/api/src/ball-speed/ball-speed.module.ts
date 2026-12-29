import { Module } from '@nestjs/common';
import { BallSpeedService } from './ball-speed.service';

@Module({
  providers: [BallSpeedService],
  exports: [BallSpeedService],
})
export class BallSpeedModule {}
