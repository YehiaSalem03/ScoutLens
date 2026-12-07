import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { MetaDto } from './meta.schemas';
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
}
