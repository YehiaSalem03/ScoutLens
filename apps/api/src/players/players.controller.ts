import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import {
  PitchCardDto,
  PitchParamsDto,
  PlayerCompQueryDto,
  PlayerDashboardDto,
  PlayerDashboardQueryDto,
  PlayerHeaderDto,
  PlayerParamsDto,
} from './players.schemas';
import { PlayersService } from './players.service';

/** Registered after SearchModule so `/players/search` is never captured by `:id`. */
@ApiTags('players')
@Controller('players')
export class PlayersController {
  constructor(@Inject(PlayersService) private readonly players: PlayersService) {}

  @Get(':id')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: PlayerHeaderDto })
  header(@Param() params: PlayerParamsDto, @Query() query: PlayerCompQueryDto) {
    return this.players.header(params.id, query.comp);
  }

  @Get(':id/dashboard')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: PlayerDashboardDto })
  dashboard(@Param() params: PlayerParamsDto, @Query() query: PlayerDashboardQueryDto) {
    return this.players.dashboard(params.id, query.comp, query.window);
  }

  @Get(':id/pitch/:kind')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: PitchCardDto })
  pitch(@Param() params: PitchParamsDto, @Query() query: PlayerCompQueryDto) {
    return this.players.pitch(params.id, params.kind, query.comp);
  }
}
