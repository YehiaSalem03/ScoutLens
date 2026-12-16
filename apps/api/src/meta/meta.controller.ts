import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { MetaDto, ReliabilityDto, ReliabilityQueryDto } from './meta.schemas';
import { MetaService } from './meta.service';

@ApiTags('meta')
@Controller('meta')
export class MetaController {
  constructor(@Inject(MetaService) private readonly meta: MetaService) {}

  /** What data this deployment serves, how complete it is, and the attribution the UI must show. */
  @Get()
  @CachePerDataVersion(60)
  @ZodResponse({ status: 200, type: MetaDto })
  get() {
    return this.meta.getMeta();
  }

  /** How many minutes each metric needs before a per-90 is stable, measured on this data. */
  @Get('reliability')
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: ReliabilityDto })
  reliability(@Query() query: ReliabilityQueryDto) {
    return this.meta.getReliability(query.comp);
  }
}
