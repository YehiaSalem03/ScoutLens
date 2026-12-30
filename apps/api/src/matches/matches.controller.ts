import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import {
  HardestGoalDto,
  HardestGoalQueryDto,
  MatchDetailDto,
  MatchListDto,
  MatchListQueryDto,
  MatchOutcomesDto,
  MatchOutcomesQueryDto,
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

  // Both stay above `:id`, which would otherwise take their names for an id.
  @Get('outcomes')
  @CachePerDataVersion(300)
  @ApiOperation({
    summary: 'Every match as three chances, from the chances each side made.',
    description: 'The same chances the expected points rest on; not betting odds.',
  })
  @ZodResponse({ status: 200, type: MatchOutcomesDto })
  outcomes(@Query() query: MatchOutcomesQueryDto) {
    return this.matches.outcomes(query.comp);
  }

  @Get('hardest-goal')
  @CachePerDataVersion(300)
  @ApiOperation({ summary: "The team's goal from the lowest xG, penalties and own goals aside." })
  @ZodResponse({ status: 200, type: HardestGoalDto })
  hardestGoal(@Query() query: HardestGoalQueryDto) {
    return this.matches.hardestGoal(query.team, query.comp);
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
