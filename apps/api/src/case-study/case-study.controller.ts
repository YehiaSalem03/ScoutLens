import { Controller, Get, Inject } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { CaseStudyResultDto } from './case-study.schemas';
import { CaseStudyService } from './case-study.service';

@ApiTags('case-study')
@Controller('case-study')
export class CaseStudyController {
  constructor(@Inject(CaseStudyService) private readonly study: CaseStudyService) {}

  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: CaseStudyResultDto })
  get() {
    return this.study.get();
  }
}
