import { Inject, Injectable } from '@nestjs/common';
import { DuckDbService } from './duckdb.service';

/**
 * `meta.data_version`, read once and memoised: the database is opened read-only and replaced
 * only by a redeploy, so the version cannot change under a running process. Every cache key
 * and ETag is derived from it.
 */
@Injectable()
export class DataVersionService {
  private cached: Promise<string> | undefined;

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get(): Promise<string> {
    this.cached ??= this.read();
    this.cached.catch(() => {
      this.cached = undefined;
    });
    return this.cached;
  }

  private read(): Promise<string> {
    return this.duck.withConnection(async (db) => {
      const [row] = await db.all<{ data_version: string }>('SELECT data_version FROM meta LIMIT 1');
      if (!row?.data_version) throw new Error('meta.data_version is empty: rebuild the database');
      return row.data_version;
    });
  }
}
