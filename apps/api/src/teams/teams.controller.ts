import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import {
  LeagueQueryDto,
  LeagueTableDto,
  TeamCompQueryDto,
  TeamDashboardDto,
  TeamDashboardQueryDto,
  TeamHeaderDto,
  TeamParamsDto,
  TeamSetPiecesDto,
} from './teams.schemas';
import { TeamsService } from './teams.service';

@ApiTags('teams')
@Controller('teams')
export class TeamsController {
  constructor(@Inject(TeamsService) private readonly teams: TeamsService) {}

  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: LeagueTableDto })
  league(@Query() query: LeagueQueryDto) {
    return this.teams.leagueTable(query.comp);
  }

  @Get(':id')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: TeamHeaderDto })
  header(@Param() params: TeamParamsDto, @Query() query: TeamCompQueryDto) {
    return this.teams.header(params.id, query.comp);
  }

  @Get(':id/dashboard')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: TeamDashboardDto })
  dashboard(@Param() params: TeamParamsDto, @Query() query: TeamDashboardQueryDto) {
    return this.teams.dashboard(params.id, query.comp, query.window);
  }

  @Get(':id/set-pieces')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: TeamSetPiecesDto })
  setPieces(@Param() params: TeamParamsDto, @Query() query: TeamCompQueryDto) {
    return this.teams.setPieces(params.id, query.comp);
  }
}
