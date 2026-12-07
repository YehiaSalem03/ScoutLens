import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { SimilarParamsDto, SimilarQueryDto, SimilarResultDto } from './similarity.schemas';
import { SimilarityService } from './similarity.service';

/** `players/:id/similar` has three segments, so it never collides with `players/:id` or `players/search`. */
@ApiTags('players')
@Controller('players')
export class SimilarityController {
  constructor(@Inject(SimilarityService) private readonly similarity: SimilarityService) {}

  @Get(':id/similar')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: SimilarResultDto })
  similar(@Param() params: SimilarParamsDto, @Query() query: SimilarQueryDto) {
    return this.similarity.similar(params.id, query);
  }
}
