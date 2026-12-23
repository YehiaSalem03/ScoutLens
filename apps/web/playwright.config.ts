/**
 * E2E runs against the real stack on the synthetic fixture database: the Nest API (built, then
 * started on 3101) and the Next app (built, then started on 3100). Ports differ from the dev
 * defaults (3000/3001) so a running dev server never gets tested by accident, and `DATA_SCOPE`
 * is pinned to `fixture`: e2e never touches StatsBomb data (docs/DATA_LICENCES.md).
 *
 * A server already on either port is never reused: other worktrees use the same ports, so it may
 * be another folder's code. The run stops with a message instead (e2e/ports.ts).
 */
import { defineConfig, devices } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPortsFree } from './e2e/ports';

const API_PORT = 3101;
const WEB_PORT = 3100;
const API_URL = `http://localhost:${API_PORT}`;
const webDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(webDir, '..', '..');

// Only the first load checks: workers load this file again once the servers are up, and inherit
// the variable. `--list` starts no server.
if (!process.env.SCOUTLENS_PORTS_CHECKED && !process.argv.includes('--list')) {
  await assertPortsFree([API_PORT, WEB_PORT]);
  process.env.SCOUTLENS_PORTS_CHECKED = '1';
}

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
      // Builds the fixture DB (idempotent, about a second), adds the invented case study to it, then
      // builds the API and serves it.
      command: `node data/pipeline/src/cli.ts build --scope=fixture && node apps/web/e2e/seed-case-study.ts && pnpm --filter @scoutlens/api build && node apps/api/dist/main.js`,
      cwd: repoRoot,
      url: `${API_URL}/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        DATA_SCOPE: 'fixture',
        DATA_DIR: resolve(repoRoot, 'data'),
        PORT: String(API_PORT),
        NODE_ENV: 'production',
        DOCS_ENABLED: 'false',
        LOG_LEVEL: 'warn',
        // e2e fires many requests from one IP in a minute; this is not a throttling test.
        RATE_LIMIT_DEFAULT_PER_MIN: '100000',
        // Nor of the replay cap, which parallel workers would hit; the API's own e2e covers it.
        REPLAY_MAX_STREAMS_PER_IP: '100',
      },
    },
    {
      command: `pnpm build && pnpm exec next start -p ${WEB_PORT}`,
      cwd: webDir,
      url: `http://localhost:${WEB_PORT}`,
      timeout: 240_000,
      reuseExistingServer: false,
      env: { API_URL, NODE_ENV: 'production' },
    },
  ],
});
