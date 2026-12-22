import { Module } from '@nestjs/common';
import { CaseStudyController } from './case-study.controller';
import { CaseStudyService } from './case-study.service';

@Module({ controllers: [CaseStudyController], providers: [CaseStudyService] })
export class CaseStudyModule {}
