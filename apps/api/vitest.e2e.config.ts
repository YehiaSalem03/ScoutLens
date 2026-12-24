import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [swc.vite()],
  test: {
    include: ['test/**/*.e2e.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 20_000,
    // The squad-lab setup takes 6-8 s of the default 10 s and timed out on a busy PC.
    hookTimeout: 20_000,
  },
});
