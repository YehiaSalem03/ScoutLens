import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env';
import { resolveDuckDbPath } from './data-path';

const at = (extra: Record<string, string>) =>
  resolveDuckDbPath(loadEnv({ DATA_DIR: '/d', ...extra }));

describe('resolveDuckDbPath', () => {
  it('uses build/scoutlens.duckdb for a real scope', () => {
    expect(at({ DATA_SCOPE: 'pl1516' })).toBe(join(resolve('/d'), 'build', 'scoutlens.duckdb'));
  });

  it('uses the variant directory for the fixture scope (the pipeline keeps fixtures apart)', () => {
    expect(at({ DATA_SCOPE: 'fixture' })).toBe(
      join(resolve('/d'), 'build', 'fixture-a', 'scoutlens.duckdb'),
    );
    expect(at({ DATA_SCOPE: 'fixture', FIXTURE_VARIANT: 'b' })).toBe(
      join(resolve('/d'), 'build', 'fixture-b', 'scoutlens.duckdb'),
    );
  });

  it('lets DUCKDB_PATH override the derivation', () => {
    expect(at({ DUCKDB_PATH: '/x/y.duckdb' })).toBe(resolve('/x/y.duckdb'));
  });
});
