/**
 * E2E runs against the real stack on the synthetic fixture database: the Nest API (built, then
 * started on 3101) and the Next app (built, then started on 3100). Ports differ from the dev
 * defaults (3000/3001) so a running dev server never gets tested by accident, and `DATA_SCOPE`
 * is pinned to `fixture`: e2e never touches StatsBomb data (docs/DATA_LICENCES.md).
 */
import { defineConfig, devices } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_PORT = 3101;
const WEB_PORT = 3100;
const API_URL = `http://localhost:${API_PORT}`;
const webDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(webDir, '..', '..');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Builds the fixture DB (idempotent, about a second), then the API, then serves it.
      command: `node data/pipeline/src/cli.ts build --scope=fixture && pnpm --filter @scoutlens/api build && node apps/api/dist/main.js`,
      cwd: repoRoot,
      url: `${API_URL}/health`,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: {
        DATA_SCOPE: 'fixture',
        DATA_DIR: resolve(repoRoot, 'data'),
        PORT: String(API_PORT),
        NODE_ENV: 'production',
        DOCS_ENABLED: 'false',
        LOG_LEVEL: 'warn',
        // e2e fires many requests from one IP in a minute; this is not a throttling test.
        RATE_LIMIT_DEFAULT_PER_MIN: '100000',
      },
    },
    {
      command: `pnpm build && pnpm exec next start -p ${WEB_PORT}`,
      cwd: webDir,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: !process.env.CI,
      env: { API_URL, NODE_ENV: 'production' },
    },
  ],
});
