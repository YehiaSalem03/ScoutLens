// Screenshot every ScoutLens screen in every reachable state, at 1440 and 390 px.
// Usage: node capture.mjs <outDir> [--only=<screen-substring>]
// Needs: web (real API) on :3000, web (dead API) on :3002 (override with LIVE_URL and DEAD_URL). Uses apps/web's Playwright.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, '../package.json'));
const { chromium } = require('@playwright/test');

if (!process.argv[2]) throw new Error('Usage: node capture.mjs <outDir> [--only=<screen>]');
const outDir = resolve(process.argv[2]);
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const ids = JSON.parse(readFileSync(join(here, 'ids.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });

const LIVE = process.env.LIVE_URL ?? 'http://localhost:3000';
const DEAD = process.env.DEAD_URL ?? 'http://localhost:3002';
const WIDTHS = { 1440: { width: 1440, height: 900 }, 390: { width: 390, height: 844 } };
const { mahrez, vardy, kante, ozil, team, match, comp } = ids;

const SHORTLIST = {
  version: 1,
  dispositions: [],
  entries: [
    [mahrez, 'Riyad Mahrez', 'AM_W', 3090, 'recommended'],
    [kante, "N'Golo Kanté", 'DM_CM', 3240, 'analysing'],
    [ozil, 'Mesut Özil', 'AM_W', 3050, 'watching'],
    [vardy, 'Jamie Vardy', 'ST', 3200, 'watching'],
  ].map(([player_id, name, position_group, minutes, column]) => ({
    player_id,
    comp_season: comp,
    name,
    team_name: null,
    position_group,
    minutes,
    column,
    notes: column === 'recommended' ? 'Elite chance creation from the right.' : '',
    tags: [],
    added_at: '2026-12-01T10:00:00.000Z',
  })),
};

// [screen, path, optional action after load]
const clickTab = (name) => async (p) => {
  await p.getByRole('tab', { name }).first().click();
  await p.waitForTimeout(1500);
};
const SCREENS = [
  ['home', '/'],
  ['profile-overview', `/players/${mahrez}`],
  ['profile-pitch', `/players/${mahrez}`, clickTab(/pitch/i)],
  ['profile-similar', `/players/${mahrez}`, clickTab(/similar/i)],
  ['profile-report', `/players/${mahrez}`, clickTab(/report/i)],
  ['similar', `/players/${mahrez}/similar`],
  ['report', `/players/${mahrez}/report`],
  ['compare', `/compare?ids=${mahrez},${ozil},${vardy}`],
  ['teams', '/teams'],
  ['team-overview', `/teams/${team}`],
  ['team-insights', `/teams/${team}?tab=insights`],
  ['team-whatif', `/teams/${team}?tab=whatif`],
  ['team-investigate', `/teams/${team}?tab=investigate`],
  ['matches', '/matches'],
  ['replay', `/matches/${match}/replay`],
  ['squad-lab', `/squad-lab?team=${team}`],
  ['shortlist', '/shortlist'],
];
const EMPTY = [
  ['home', '/?q=zzzzqx'],
  ['compare', '/compare'],
  ['shortlist', '/shortlist'],
  ['squad-lab', '/squad-lab'],
  ['player-404', '/players/99999999'],
  ['team-404', '/teams/999999'],
  ['page-404', '/no-such-page'],
];
const ERROR = [
  ['home', '/'],
  ['profile-overview', `/players/${mahrez}`],
  ['compare', `/compare?ids=${mahrez},${ozil}`],
  ['teams', '/teams'],
  ['team-overview', `/teams/${team}`],
  ['matches', '/matches'],
  ['replay', `/matches/${match}/replay`],
  ['squad-lab', `/squad-lab?team=${team}`],
];

const counts = {};
const failures = [];
const want = (screen) => !only || screen.includes(only);

async function newPage(browser, width, theme, { shortlist = true, reducedMotion = 'reduce' } = {}) {
  const ctx = await browser.newContext({
    viewport: WIDTHS[width],
    reducedMotion,
    deviceScaleFactor: 1,
  });
  await ctx.addInitScript(
    ([t, s]) => {
      localStorage.setItem('scoutlens-theme', t);
      if (s) localStorage.setItem('scoutlens.shortlist.v1', s);
      else localStorage.removeItem('scoutlens.shortlist.v1');
    },
    [theme, shortlist ? JSON.stringify(SHORTLIST) : null],
  );
  return { ctx, page: await ctx.newPage() };
}

async function shot(page, screen, state, width, theme) {
  const file = `${screen}__${state}__${width}__${theme}.png`;
  await page.screenshot({ path: join(outDir, file), fullPage: true });
  counts[state] = (counts[state] ?? 0) + 1;
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

async function run(browser, label, fn) {
  try {
    await fn();
  } catch (e) {
    failures.push(`${label}: ${e.message.split('\n')[0]}`);
  }
}

const browser = await chromium.launch();

// --ai: a small pass with the AI provider on (API started from apps/api so it reads .env).
// Kept apart from the main run so narration quota is spent on a handful of screens only.
if (process.argv.includes('--ai')) {
  const AI = [
    ['profile-overview', `/players/${mahrez}`, null],
    ['team-overview', `/teams/${team}`, null],
    [
      'chat',
      `/teams/${team}`,
      async (p) => {
        await p.getByRole('button', { name: 'Ask Scout Desk' }).first().click();
        await p.getByLabel('Your question').fill('Which Leicester players outperformed their xG?');
        await p.keyboard.press('Enter');
        await p.waitForTimeout(25_000);
      },
    ],
  ];
  for (const [screen, path, act] of AI) {
    for (const width of act ? [1440] : [1440, 390]) {
      await run(browser, `${screen} ai ${width}`, async () => {
        const { ctx, page } = await newPage(browser, width, 'dark');
        await page.goto(LIVE + path, { waitUntil: 'domcontentloaded' });
        await settle(page);
        // narration loads as cards near the viewport: scroll through once, then back to the top
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 600) {
            scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 400));
          }
          scrollTo(0, 0);
        });
        await page.waitForTimeout(8000);
        if (act) await act(page);
        await page.screenshot({
          path: join(outDir, `${screen}__ai__${width}__dark.png`),
          fullPage: !act,
        });
        counts.ai = (counts.ai ?? 0) + 1;
        await ctx.close();
      });
    }
  }
  await browser.close();
  console.table(counts);
  failures.forEach((f) => console.log(' -', f));
  process.exit(0);
}

// filled: every screen, both widths, both themes
for (const [screen, path, act] of SCREENS) {
  if (!want(screen)) continue;
  for (const width of [1440, 390])
    for (const theme of ['dark', 'light']) {
      await run(browser, `${screen} filled ${width} ${theme}`, async () => {
        const { ctx, page } = await newPage(browser, width, theme);
        await page.goto(LIVE + path, { waitUntil: 'domcontentloaded' });
        await settle(page);
        if (act) await act(page);
        if (screen === 'replay') await page.waitForTimeout(2500);
        await shot(page, screen, 'filled', width, theme);
        await ctx.close();
      });
    }
}

// loading: browser /api calls held, so client-side surfaces show their loading UI
for (const [screen, path, act] of SCREENS) {
  if (!want(screen)) continue;
  for (const width of [1440, 390]) {
    await run(browser, `${screen} loading ${width}`, async () => {
      const { ctx, page } = await newPage(browser, width, 'dark');
      await page.route('**/api/**', () => new Promise(() => {}));
      await page.goto(LIVE + path, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(1200);
      if (act) await act(page).catch(() => {});
      await shot(page, screen, 'loading', width, 'dark');
      await ctx.close();
    });
  }
}

// empty
for (const [screen, path] of EMPTY) {
  if (!want(screen)) continue;
  for (const width of [1440, 390]) {
    await run(browser, `${screen} empty ${width}`, async () => {
      const { ctx, page } = await newPage(browser, width, 'dark', { shortlist: false });
      await page.goto(LIVE + path, { waitUntil: 'domcontentloaded' });
      await settle(page);
      await shot(page, screen, 'empty', width, 'dark');
      await ctx.close();
    });
  }
}

// error: the web server on :3002 points at a dead API
for (const [screen, path] of ERROR) {
  if (!want(screen)) continue;
  for (const width of [1440, 390]) {
    await run(browser, `${screen} error ${width}`, async () => {
      const { ctx, page } = await newPage(browser, width, 'dark');
      // The /api rewrite target is fixed at build time, so fail browser calls here too.
      await page.route('**/api/**', (r) =>
        r.fulfill({
          status: 500,
          contentType: 'application/json',
          body: '{"statusCode":500,"error":"internal","message":"down"}',
        }),
      );
      await page.goto(DEAD + path, { waitUntil: 'domcontentloaded' });
      await settle(page);
      await shot(page, screen, 'error', width, 'dark');
      await ctx.close();
    });
  }
}

// interactions
const INTERACTIONS = [
  [
    'palette',
    1440,
    '/',
    async (p) => {
      await p.keyboard.press('Control+k');
      await p.keyboard.type('Mahrez');
      await p.waitForTimeout(1500);
    },
  ],
  [
    'palette',
    390,
    '/',
    async (p) => {
      await p.getByRole('button', { name: 'Search', exact: true }).first().click();
      await p.keyboard.type('Mahrez');
      await p.waitForTimeout(1500);
    },
  ],
  [
    'chat',
    1440,
    `/players/${mahrez}`,
    async (p) => {
      await p.getByRole('button', { name: 'Ask Scout Desk' }).first().click();
      await p.waitForTimeout(800);
    },
  ],
  [
    'mobile-nav',
    390,
    '/',
    async (p) => {
      await p.getByRole('button', { name: 'Open menu' }).click();
      await p.waitForTimeout(600);
    },
  ],
  [
    'focus-nav',
    1440,
    '/',
    async (p) => {
      for (let i = 0; i < 4; i++) await p.keyboard.press('Tab');
      await p.waitForTimeout(300);
    },
  ],
  // loading as a user meets it: after an interaction, with the next /api call held
  [
    'home-refetch',
    1440,
    '/',
    async (p) => {
      await p.route('**/api/**', () => new Promise(() => {}));
      await p.getByRole('button', { name: 'Striker' }).first().click();
      await p.waitForTimeout(1200);
    },
  ],
  [
    'home-refetch',
    390,
    '/',
    async (p) => {
      await p.route('**/api/**', () => new Promise(() => {}));
      await p.getByRole('button', { name: 'Striker' }).first().click();
      await p.waitForTimeout(1200);
    },
  ],
  [
    'compare-pick',
    1440,
    '/compare',
    async (p) => {
      await p.route('**/api/**', () => new Promise(() => {}));
      await p.getByPlaceholder(/Search a player/).fill('Mahrez');
      await p.waitForTimeout(1500);
    },
  ],
  [
    'tooltip',
    1440,
    '/',
    async (p) => {
      const t = p.locator('button[aria-label^="What is"]:visible').first();
      await t.hover();
      await t.focus();
      await p.waitForTimeout(900);
    },
  ],
];
for (const [name, width, path, act] of INTERACTIONS) {
  if (!want(name)) continue;
  await run(browser, `${name} ${width}`, async () => {
    const { ctx, page } = await newPage(browser, width, 'dark');
    await page.goto(LIVE + path, { waitUntil: 'domcontentloaded' });
    await settle(page);
    await act(page);
    await page.screenshot({ path: join(outDir, `${name}__interaction__${width}__dark.png`) });
    counts.interaction = (counts.interaction ?? 0) + 1;
    await ctx.close();
  });
}

await browser.close();
writeFileSync(join(outDir, '_coverage.json'), JSON.stringify({ counts, failures }, null, 2));
console.table(counts);
if (failures.length) {
  console.log('FAILED:');
  failures.forEach((f) => console.log(' -', f));
}
