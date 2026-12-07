import { Global, Module } from '@nestjs/common';
import { DataVersionService } from './data-version.service';
import { DuckDbService } from './duckdb.service';

@Global()
@Module({
  providers: [DuckDbService, DataVersionService],
  exports: [DuckDbService, DataVersionService],
})
export class DataModule {}
