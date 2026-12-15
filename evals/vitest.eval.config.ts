import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC (not esbuild) so the Nest services this imports get their decorator metadata.
export default defineConfig({
  plugins: [swc.vite()],
  test: {
    include: ['src/run.eval.ts', 'src/search-intent.eval.ts'],
    environment: 'node',
    testTimeout: 600_000,
    hookTimeout: 60_000,
  },
});
