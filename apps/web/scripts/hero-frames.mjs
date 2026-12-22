/**
 * Videos and stills of Home's animations, to compare a change before and after by eye.
 *   node apps/web/scripts/hero-frames.mjs <outDir> [--serve] [--sheet]
 *     --serve   start the built API and web app on :3201/:3200; else web on :3000 or LIVE_URL
 *     --sheet   also build one contact sheet per viewport and theme from the stills
 *
 * For mobile and desktop, dark and light: a video of /?splash=1, stills of the splash (seconds
 * after navigation) and of the hero (seconds after `scoutlens:splash-done`), then stills after
 * scrolling to each animated block below it. File names are fixed, so two folders line up.
 *
 * Design position: the four combinations run one by one, because recordings that share the CPU
 * drop frames and shift the stills. The frames show real data, so they are never written inside
 * the repository.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isInside, worktrees } from '../../../scripts/lib/repo.mjs';
import { withServers } from './lib/serve.mjs';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(webDir, 'package.json'));
const { chromium } = require('@playwright/test');

const VIEWPORTS = {
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};
const THEMES = ['dark', 'light'];
const SPLASH_AT = [0.3, 0.7, 1.1, 1.5];
const HERO_AT = [0.3, 0.8, 1.5, 3, 6, 12];
const VIDEO_S = 16;
const SCROLL_AT = [0.1, 1];
const SCROLL_TO = {
  spotlight: '[data-testid="spotlight"]',
  start: 'section[aria-labelledby="home-start"]',
  results: '[data-testid="player-row"]:visible',
};
/** Room left above a scrolled-to block, so the sticky header does not cover it. */
const HEADER_PX = 80;
const SHEETS = {
  mobile: { columns: 6, width: 220 },
  desktop: { columns: 4, width: 460 },
};

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    serve: { type: 'boolean', default: false },
    sheet: { type: 'boolean', default: false },
  },
});
if (positionals.length !== 1)
  throw new Error('Usage: node hero-frames.mjs <outDir> [--serve] [--sheet]');
if (flags.serve && process.env.LIVE_URL)
  throw new Error('--serve starts its own servers: unset LIVE_URL, or drop --serve.');
const outDir = resolve(positionals[0]);
if (worktrees().some((tree) => isInside(outDir, tree.path)))
  throw new Error(
    `${outDir} is inside the repository. The frames show real data: write elsewhere.`,
  );
mkdirSync(outDir, { recursive: true });

/** Waits until the page's clock passes `seconds` after navigation, or after the splash ended. */
const reach = (page, seconds, from) =>
  page.waitForFunction(
    ([ms, start]) => performance.now() >= (start === 'splash' ? window.__splashDoneAt : start) + ms,
    [seconds * 1000, from],
    { polling: 'raf', timeout: 30_000 },
  );

async function capture(browser, base, viewport, theme) {
  const name = `${viewport}-${theme}`;
  const videoDir = join(outDir, `.video-${name}`);
  const { viewport: size } = VIEWPORTS[viewport];
  const context = await browser.newContext({
    ...VIEWPORTS[viewport],
    colorScheme: theme,
    recordVideo: { dir: videoDir, size },
  });
  const stills = [];
  try {
    await context.addInitScript((t) => {
      localStorage.setItem('scoutlens-theme', t);
      window.addEventListener('scoutlens:splash-done', () => {
        window.__splashDoneAt = performance.now();
      });
    }, theme);
    const page = await context.newPage();
    const still = async (label, at, from) => {
      await reach(page, at, from);
      // How far after the asked time the shot was taken: large values make a comparison unfair.
      const late = await page.evaluate(
        ([ms, start]) =>
          performance.now() - (start === 'splash' ? window.__splashDoneAt : start) - ms,
        [at * 1000, from],
      );
      const file = `${name}-${label}-${at}s.png`;
      await page.screenshot({ path: join(outDir, file) });
      stills.push({ file, late_ms: Math.round(late) });
    };

    await page.goto(`${base}/?splash=1`, { waitUntil: 'commit' });
    for (const at of SPLASH_AT) await still('splash', at, 0);
    await page.waitForFunction(() => window.__splashDoneAt !== undefined, null, {
      timeout: 30_000,
    });
    for (const at of HERO_AT) await still('hero', at, 'splash');
    await reach(page, VIDEO_S, 0);
    for (const [label, selector] of Object.entries(SCROLL_TO)) {
      const scrolledAt = await page
        .locator(selector)
        .first()
        .evaluate((el, header) => {
          const top = el.getBoundingClientRect().top + window.scrollY - header;
          window.scrollTo({ top, behavior: 'instant' });
          return performance.now();
        }, HEADER_PX);
      for (const at of SCROLL_AT) await still(label, at, scrolledAt);
    }
    const video = page.video();
    await context.close();
    await video.saveAs(join(outDir, `${name}.webm`));
  } finally {
    await context.close();
    rmSync(videoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  const worst = Math.max(...stills.map((s) => s.late_ms));
  console.log(
    `${name}: ${stills.length} stills and a video; the latest still was ${worst} ms late`,
  );
  return stills;
}

async function sheet(browser, viewport, theme, stills) {
  const { columns, width } = SHEETS[viewport];
  const figures = stills.map(({ file }) => {
    const data = readFileSync(join(outDir, file)).toString('base64');
    const label = file.slice(`${viewport}-${theme}-`.length, -'.png'.length);
    return `<figure><img src="data:image/png;base64,${data}"><figcaption>${label}</figcaption></figure>`;
  });
  const page = await browser.newPage({
    viewport: { width: columns * (width + 12) + 12, height: 600 },
  });
  try {
    await page.setContent(
      `<style>body{margin:0;padding:12px;background:#777;font:14px sans-serif;display:grid;` +
        `grid-template-columns:repeat(${columns},${width}px);gap:12px;align-items:start}` +
        `figure{margin:0;background:#fff}img{display:block;width:100%}` +
        `figcaption{padding:4px 6px;color:#000}</style>${figures.join('')}`,
    );
    const path = join(outDir, `sheet-${viewport}-${theme}.png`);
    await page.screenshot({ path, fullPage: true });
    console.log(`sheet ${path}`);
  } finally {
    await page.close();
  }
}

async function run(base) {
  const browser = await chromium.launch();
  try {
    const taken = [];
    for (const viewport of Object.keys(VIEWPORTS))
      for (const theme of THEMES)
        taken.push({ viewport, theme, stills: await capture(browser, base, viewport, theme) });
    writeFileSync(join(outDir, 'timing.json'), JSON.stringify(taken, null, 2));
    if (flags.sheet)
      for (const { viewport, theme, stills } of taken)
        await sheet(browser, viewport, theme, stills);
  } finally {
    await browser.close();
  }
}

if (flags.serve) await withServers(({ web }) => run(web));
else await run(process.env.LIVE_URL ?? 'http://localhost:3000');
