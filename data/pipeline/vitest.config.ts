import { defineConfig } from 'vitest/config';

// Most tests here build a real DuckDB file, which takes longer than the 5 s default on a busy machine.
export default defineConfig({
  test: { testTimeout: 30_000, hookTimeout: 30_000 },
});
