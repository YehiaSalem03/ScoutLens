import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import {
  LineupParamsDto,
  LineupQueryDto,
  SquadLineupDto,
  WhatIfBodyDto,
  WhatIfResultDto,
} from './squad-lab.schemas';
import { SquadLabService } from './squad-lab.service';

/**
 * `teams/:id/lineup` lives here, not in TeamsController: it is the squad lab's read model and
 * its only consumer. The what-if is a POST for its body but is deterministic and not cached
 * (the response cache covers GET routes only).
 */
@ApiTags('squad-lab')
@Controller()
export class SquadLabController {
  constructor(@Inject(SquadLabService) private readonly squadLab: SquadLabService) {}

  @Get('teams/:id/lineup')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: SquadLineupDto })
  lineup(@Param() params: LineupParamsDto, @Query() query: LineupQueryDto) {
    return this.squadLab.lineup(params.id, query.comp);
  }

  @Post('squad-lab/whatif')
  @HttpCode(200)
  @ZodResponse({ status: 200, type: WhatIfResultDto })
  whatIf(@Body() body: WhatIfBodyDto) {
    return this.squadLab.whatIf(body);
  }
}
