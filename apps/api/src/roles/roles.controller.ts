import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { CachePerDataVersion } from '../cache/cache.decorators';
import { RolesQueryDto, RolesResultDto } from './roles.schemas';
import { RolesService } from './roles.service';

@ApiTags('roles')
@Controller('roles')
export class RolesController {
  constructor(@Inject(RolesService) private readonly roles: RolesService) {}

  @Get()
  @CachePerDataVersion(300)
  @ZodResponse({ status: 200, type: RolesResultDto })
  list(@Query() query: RolesQueryDto) {
    return this.roles.list(query.comp, query.pos);
  }
}
