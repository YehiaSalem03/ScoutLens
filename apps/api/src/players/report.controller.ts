import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ZodResponse } from 'nestjs-zod';
import { PlayerCompQueryDto, PlayerParamsDto } from './players.schemas';
import { ReportPayloadDto } from './report.schemas';
import { ReportService } from './report.service';

/** Not cached: `generated_at` is part of the payload and must be the time of the request. */
@ApiTags('players')
@Controller('players')
export class ReportController {
  constructor(@Inject(ReportService) private readonly report: ReportService) {}

  @Get(':id/report')
  @ZodResponse({ status: 200, type: ReportPayloadDto })
  get(@Param() params: PlayerParamsDto, @Query() query: PlayerCompQueryDto) {
    return this.report.report(params.id, query.comp);
  }
}
