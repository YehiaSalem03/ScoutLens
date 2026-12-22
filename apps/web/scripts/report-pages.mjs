// Prints every player's report to PDF and lists any that is not exactly one A4 page.
// Usage: node report-pages.mjs <outDir> [--ids=1,2,3]
// Needs the web app on real data at :3000 and its API at :3001 (override with LIVE_URL and API_URL).
// Keep <outDir> outside the repository: the PDFs hold StatsBomb data.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, '../package.json'));
const { chromium } = require('@playwright/test');

const WEB = process.env.LIVE_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:3001';
const PARALLEL = 6;

const [outArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!outArg) throw new Error('Usage: node report-pages.mjs <outDir> [--ids=1,2,3]');
const outDir = resolve(outArg);
mkdirSync(outDir, { recursive: true });

/** Every player id, a page of the search at a time; a transferred player has several rows. */
async function allIds() {
  const ids = new Set();
  for (let page = 1; ; page += 1) {
    const res = await fetch(`${API}/players/search?minMinutes=0&pageSize=50&page=${page}`);
    if (!res.ok) throw new Error(`player list: HTTP ${res.status}`);
    const { items } = await res.json();
    if (!items.length) return [...ids];
    for (const row of items) ids.add(row.player_id);
  }
}

const chosen = process.argv.find((a) => a.startsWith('--ids='))?.slice(6);
const ids = chosen ? chosen.split(',').map(Number) : await allIds();

/** Page objects in a PDF (`/Type /Page`, not `/Type /Pages`). */
const pageCount = (pdf) => (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;

const browser = await chromium.launch();
const context = await browser.newContext();
const queue = [...ids];
const wrong = [];

async function worker() {
  const page = await context.newPage();
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    try {
      const res = await page.goto(`${WEB}/players/${id}/report`, { waitUntil: 'load' });
      if (!res?.ok()) throw new Error(`HTTP ${res?.status()}`);
      await page.locator('#content [data-testid="report"]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
      writeFileSync(join(outDir, `${id}.pdf`), pdf);
      const pages = pageCount(pdf);
      if (pages !== 1) wrong.push(`${id}: ${pages} pages`);
    } catch (error) {
      wrong.push(`${id}: ${String(error.message ?? error).split('\n')[0]}`);
    }
  }
}

const started = Date.now();
await Promise.all(Array.from({ length: PARALLEL }, worker));
await browser.close();

for (const line of wrong) console.log(line);
console.log(
  `${ids.length} reports, ${wrong.length} not one page, ${Math.round((Date.now() - started) / 1000)}s`,
);
process.exitCode = wrong.length ? 1 : 0;
