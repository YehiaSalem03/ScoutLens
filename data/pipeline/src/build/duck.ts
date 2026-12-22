/** Thin DuckDB helpers shared by the Parquet writer, the build and the checks. */
import { DuckDBInstance } from '@duckdb/node-api';
import type { DuckDBConnection } from '@duckdb/node-api';

export interface Duck {
  conn: DuckDBConnection;
  close(): void;
}

/** `threads` caps the workers. With 1, sums always add up in the same order, so a rebuild repeats to the last bit. */
export async function openDuck(
  path = ':memory:',
  readOnly = false,
  threads?: number,
): Promise<Duck> {
  const instance = await DuckDBInstance.create(path, {
    ...(readOnly ? { access_mode: 'READ_ONLY' } : {}),
    ...(threads === undefined ? {} : { threads: String(threads) }),
  });
  const conn = await instance.connect();
  return {
    conn,
    close() {
      conn.closeSync();
      instance.closeSync();
    },
  };
}

/** Rows as plain objects. BIGINT comes back as a string: cast to INTEGER in SQL when a number is needed. */
export async function rows<T = Record<string, unknown>>(
  conn: DuckDBConnection,
  sql: string,
): Promise<T[]> {
  const result = await conn.runAndReadAll(sql);
  return result.getRowObjectsJson() as T[];
}

/** A SQL string literal. Paths are forward-slashed because DuckDB accepts them on Windows. */
export function sqlString(value: string): string {
  return `'${value.replaceAll('\\', '/').replaceAll("'", "''")}'`;
}
