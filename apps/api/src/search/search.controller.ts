import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { PlayerSearchPageDto, PlayerSearchQueryDto } from './search.schemas';
import { SearchService } from './search.service';

@ApiTags('players')
@Controller('players/search')
export class SearchController {
  constructor(@Inject(SearchService) private readonly search: SearchService) {}

  /**
   * Registered as its own controller (not on a `players/:id` controller) so the literal `search`
   * segment can never be captured as an id. Phase 3c's PlayersController must load after it.
   */
  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: PlayerSearchPageDto })
  get(@Query() query: PlayerSearchQueryDto) {
    return this.search.searchPlayers(query);
  }
}
