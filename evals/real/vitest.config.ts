import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    include: ['real/run.eval.ts'],
    environment: 'node',
    // A whole run waits on per-minute limits; `--limit` keeps a run short.
    testTimeout: 60 * 60_000,
    disableConsoleIntercept: true,
  },
});
