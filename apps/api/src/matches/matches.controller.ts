import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import {
  MatchDetailDto,
  MatchListDto,
  MatchListQueryDto,
  MatchParamsDto,
  MatchStatsDto,
} from './matches.schemas';
import { MatchesService } from './matches.service';

@ApiTags('matches')
@Controller('matches')
export class MatchesController {
  constructor(@Inject(MatchesService) private readonly matches: MatchesService) {}

  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: MatchListDto })
  list(@Query() query: MatchListQueryDto) {
    return this.matches.list(query.comp, query.team);
  }

  @Get(':id')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: MatchDetailDto })
  detail(@Param() params: MatchParamsDto) {
    return this.matches.detail(params.id);
  }

  @Get(':id/stats')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: MatchStatsDto })
  stats(@Param() params: MatchParamsDto) {
    return this.matches.stats(params.id);
  }
}
