import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC (not esbuild) so Nest's constructor and @Query() decorator metadata exists in tests.
export default defineConfig({
  plugins: [swc.vite()],
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
