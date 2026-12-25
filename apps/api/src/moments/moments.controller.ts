import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { MomentsGuard } from './moments.guard';
import { MatchMomentsDto, MomentsParamsDto } from './moments.schemas';
import { MomentsService } from './moments.service';

@ApiTags('matches')
@Controller('matches')
export class MomentsController {
  constructor(@Inject(MomentsService) private readonly moments: MomentsService) {}

  @Get(':id/moments')
  @UseGuards(MomentsGuard)
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: MatchMomentsDto })
  list(@Param() params: MomentsParamsDto) {
    return this.moments.forMatch(params.id);
  }
}
