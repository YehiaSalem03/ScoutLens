import { Module } from '@nestjs/common';
import { SquadLabController } from './squad-lab.controller';
import { SquadLabService } from './squad-lab.service';

@Module({
  controllers: [SquadLabController],
  providers: [SquadLabService],
  exports: [SquadLabService],
})
export class SquadLabModule {}
