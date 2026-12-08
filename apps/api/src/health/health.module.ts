import { Module } from '@nestjs/common';
import { AiStatusModule } from '../ai/ai-status.module';
import { HealthController } from './health.controller';

@Module({ imports: [AiStatusModule], controllers: [HealthController] })
export class HealthModule {}
