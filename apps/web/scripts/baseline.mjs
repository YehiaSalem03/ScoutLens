// Lighthouse (performance + accessibility, mobile and desktop) and axe (light + dark) on key screens.
// Usage: node baseline.mjs <out.json>   (web on :3000 against the real API)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, '..');
const require = createRequire(join(webDir, 'package.json'));
const { chromium } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');

if (!process.argv[2]) throw new Error('Usage: node baseline.mjs <out.json>');
const out = resolve(process.argv[2]);
const ids = JSON.parse(readFileSync(join(here, 'ids.json'), 'utf8'));
const BASE = process.env.LIVE_URL ?? 'http://localhost:3000';
const SCREENS = {
  home: '/',
  profile: `/players/${ids.mahrez}`,
  team: `/teams/${ids.team}`,
  compare: `/compare?ids=${ids.mahrez},${ids.ozil},${ids.vardy}`,
  replay: `/matches/${ids.match}/replay`,
};
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const tmp = mkdtempSync(join(tmpdir(), 'lh-'));
const result = { at: new Date().toISOString(), lighthouse: {}, axe: {}, bundle: {} };

// Lighthouse: median of 3 runs per screen and preset, so one noisy run doesn't set the baseline.
for (const [name, path] of Object.entries(SCREENS)) {
  for (const preset of ['mobile', 'desktop']) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const file = join(tmp, `${name}-${preset}-${i}.json`);
      const args = [
        '-y',
        'lighthouse@13.8.0',
        BASE + path,
        '--quiet',
        '--output=json',
        `--output-path=${file}`,
        '--only-categories=performance,accessibility',
        `"--chrome-path=${CHROME}"`,
        '"--chrome-flags=--headless=new --no-first-run"',
      ];
      if (preset === 'desktop') args.push('--preset=desktop');
      try {
        try {
          execFileSync('npx', args, {
            stdio: 'ignore',
            shell: true,
            env: { ...process.env, CHROME_PATH: CHROME },
          });
        } catch (e) {
          if (!existsSync(file)) throw e;
        } // Windows: LH can exit 1 on temp cleanup after writing the report
        const r = JSON.parse(readFileSync(file, 'utf8'));
        runs.push({
          performance: Math.round(r.categories.performance.score * 100),
          accessibility: Math.round(r.categories.accessibility.score * 100),
          lcp_ms: Math.round(r.audits['largest-contentful-paint'].numericValue),
          cls: +r.audits['cumulative-layout-shift'].numericValue.toFixed(3),
          tbt_ms: Math.round(r.audits['total-blocking-time'].numericValue),
          a11y_fails: Object.values(r.audits)
            .filter(
              (a) =>
                a.scoreDisplayMode === 'binary' &&
                a.score === 0 &&
                r.categories.accessibility.auditRefs.some((x) => x.id === a.id),
            )
            .map((a) => a.id),
        });
      } catch (e) {
        runs.push({ error: String(e.message).slice(0, 200) });
      }
    }
    const ok = runs.filter((r) => !r.error).sort((a, b) => a.performance - b.performance);
    result.lighthouse[`${name}/${preset}`] = ok.length
      ? { ...ok[Math.floor(ok.length / 2)], runs: ok.map((r) => r.performance) }
      : runs[0];
    console.log(name, preset, JSON.stringify(result.lighthouse[`${name}/${preset}`]));
  }
}

// axe: WCAG 2.1 A/AA, both themes, 1440 px.
const browser = await chromium.launch();
for (const [name, path] of Object.entries(SCREENS)) {
  for (const theme of ['dark', 'light']) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    await ctx.addInitScript((t) => localStorage.setItem('scoutlens-theme', t), theme);
    const page = await ctx.newPage();
    await page.goto(BASE + path);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(800);
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    result.axe[`${name}/${theme}`] = r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
    }));
    await ctx.close();
  }
}
await browser.close();

// bundle: total client JS and CSS, raw and gzip.
const sum = (dir, ext) => {
  let raw = 0,
    gz = 0,
    n = 0;
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(ext)) {
        const b = readFileSync(p);
        raw += b.length;
        gz += gzipSync(b).length;
        n++;
      }
    }
  };
  walk(dir);
  return { files: n, raw_kb: Math.round(raw / 1024), gzip_kb: Math.round(gz / 1024) };
};
result.bundle.js = sum(join(webDir, '.next/static'), '.js');
result.bundle.css = sum(join(webDir, '.next/static'), '.css');

writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.bundle), JSON.stringify(result.axe));
