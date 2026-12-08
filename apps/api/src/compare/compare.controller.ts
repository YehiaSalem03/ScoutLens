import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { CompareDashboardDto, CompareQueryDto } from './compare.schemas';
import { CompareService } from './compare.service';

@ApiTags('compare')
@Controller('compare')
export class CompareController {
  constructor(@Inject(CompareService) private readonly compare: CompareService) {}

  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: CompareDashboardDto })
  get(@Query() query: CompareQueryDto) {
    return this.compare.compare(query.ids, query.comp);
  }
}
