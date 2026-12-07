/**
 * Read-only DuckDB access.
 *
 * Design position: one process-wide instance opened `READ_ONLY` (the pipeline is the only
 * writer; a write from the API would fork the data from its `data_version`), and one
 * short-lived connection per unit of work. Connections are cheap and isolate concurrent
 * requests from each other's prepared state; they are always closed in `finally` so a
 * failing query cannot leak one.
 */
import { existsSync } from 'node:fs';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { resolveDuckDbPath } from './data-path';

export type SqlValue = string | number | boolean | null;

/** What a handler sees: rows as plain objects. BIGINT arrives as a string, so cast counts to INTEGER in SQL. */
export interface Db {
  all<T = Record<string, unknown>>(sql: string, values?: SqlValue[]): Promise<T[]>;
}

@Injectable()
export class DuckDbService implements OnApplicationShutdown {
  private instance: Promise<DuckDBInstance> | undefined;
  readonly path: string;

  constructor(@Inject(APP_CONFIG) private readonly env: Env) {
    this.path = resolveDuckDbPath(env);
  }

  /** Opens the database now so boot fails fast with an actionable message. */
  async ready(): Promise<void> {
    await this.open();
  }

  private open(): Promise<DuckDBInstance> {
    this.instance ??= (async () => {
      if (!existsSync(this.path)) {
        throw new Error(
          `DuckDB file not found at ${this.path}. Build it with \`pnpm data:build --scope=${this.env.DATA_SCOPE}\` (or set DATA_DIR / DUCKDB_PATH).`,
        );
      }
      return DuckDBInstance.create(this.path, {
        access_mode: 'READ_ONLY',
        memory_limit: this.env.DUCKDB_MEMORY_LIMIT,
        threads: String(this.env.DUCKDB_THREADS),
      });
    })();
    // A failed open must be retried on the next call (the file may appear), not cached forever.
    this.instance.catch(() => {
      this.instance = undefined;
    });
    return this.instance;
  }

  async withConnection<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    const instance = await this.open();
    const conn: DuckDBConnection = await instance.connect();
    try {
      return await fn({
        async all<R>(sql: string, values?: SqlValue[]) {
          const result = await conn.runAndReadAll(sql, values);
          return result.getRowObjectsJson() as R[];
        },
      });
    } finally {
      conn.closeSync();
    }
  }

  async onApplicationShutdown(): Promise<void> {
    const pending = this.instance;
    this.instance = undefined;
    if (pending) (await pending.catch(() => undefined))?.closeSync();
  }
}
