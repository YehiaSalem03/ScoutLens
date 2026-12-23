/**
 * Draws public/og.png from public/og.svg, the site-wide link preview.
 *   node scripts/heavy.mjs -- node apps/web/scripts/og-fallback.mjs
 *
 * Design position: crawlers do not read SVG, so the PNG is committed beside its source. Chromium
 * draws it with the repository's own Archivo, so the letters do not depend on the machine's fonts.
 */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const path = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));

const svg = await readFile(path('public/og.svg'), 'utf8');
const font = await readFile(path('app/fonts/Archivo-latin-variable.woff2'), 'base64');
const html = `<!doctype html><style>
@font-face{font-family:Archivo;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
body{margin:0}svg{display:block;width:1200px;height:630px}
</style>${svg}`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.evaluate(async () => {
    await document.fonts.load('800 88px Archivo');
    await document.fonts.ready;
  });
  await page.screenshot({ path: path('public/og.png') });
} finally {
  await browser.close();
}
