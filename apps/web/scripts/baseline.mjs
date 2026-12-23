/**
 * Lighthouse (performance + accessibility, mobile and desktop) and axe (light + dark) on key screens.
 *   node baseline.mjs <out.json> [flags]      web on :3000 (or LIVE_URL) against the real API
 *     --serve                 start the built API and web app on :3201/:3200 and stop them after
 *     --only home,profile     of home, profile, team, replay, compare, case-study
 *     --preset mobile|desktop|both            default both
 *     --runs N                per screen and preset, default 3
 *     --skip-axe
 *     --keep-raw              keep each Lighthouse report in <out.json>.raw/
 *
 * Design position: every run is stored in run order and none is dropped, so the medians can be
 * checked against their spread. Lighthouse figures move with the machine: compare two files only
 * when their benchmark_index is close.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { spawnSpec } from '../../../scripts/lib/repo.mjs';
import { withServers } from './lib/serve.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, '..');
const require = createRequire(join(webDir, 'package.json'));
const { chromium } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');

const USAGE =
  'Usage: node baseline.mjs <out.json> [--serve] ' +
  '[--only home,profile,team,replay,compare,case-study] ' +
  '[--preset mobile|desktop|both] [--runs N] [--skip-axe] [--keep-raw]';
const LIGHTHOUSE = '13.8.0';
const RUN_MS = 180_000;
// Below this the machine was busy or throttled and the scores read low.
const SLOW_BENCHMARK = 2400;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    serve: { type: 'boolean', default: false },
    only: { type: 'string' },
    preset: { type: 'string', default: 'both' },
    runs: { type: 'string', default: '3' },
    'skip-axe': { type: 'boolean', default: false },
    'keep-raw': { type: 'boolean', default: false },
  },
});
if (positionals.length !== 1) throw new Error(USAGE);
const out = resolve(positionals[0]);
const ids = JSON.parse(readFileSync(join(here, 'ids.json'), 'utf8'));
const ALL = {
  home: '/',
  profile: `/players/${ids.mahrez}`,
  team: `/teams/${ids.team}`,
  compare: `/compare?ids=${ids.mahrez},${ids.ozil},${ids.vardy}`,
  replay: `/matches/${ids.match}/replay`,
  'case-study': '/case-studies/would-scoutlens-have-found-them',
};
const names = flags.only ? flags.only.split(',') : Object.keys(ALL);
const unknown = names.filter((n) => !(n in ALL));
if (unknown.length) throw new Error(`Unknown screen: ${unknown.join(', ')}. ${USAGE}`);
if (!['mobile', 'desktop', 'both'].includes(flags.preset)) throw new Error(USAGE);
const presets = flags.preset === 'both' ? ['mobile', 'desktop'] : [flags.preset];
const runCount = Number(flags.runs);
if (!Number.isInteger(runCount) || runCount < 1) throw new Error(USAGE);
if (flags.serve && process.env.LIVE_URL)
  throw new Error('--serve starts its own servers: unset LIVE_URL, or drop --serve.');

const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const tmp = mkdtempSync(join(tmpdir(), 'lh-'));
const rawDir = flags['keep-raw'] ? `${out}.raw` : tmp;
mkdirSync(dirname(out), { recursive: true });
mkdirSync(rawDir, { recursive: true });

/** The CLI npx already downloaded, run by node directly so no shell reads the arguments. */
function cachedLighthouse() {
  const cache = process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'npm-cache/_npx')
    : join(homedir(), '.npm/_npx');
  if (!existsSync(cache)) return null;
  for (const entry of readdirSync(cache)) {
    const dir = join(cache, entry, 'node_modules/lighthouse');
    try {
      const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      if (version === LIGHTHOUSE) return join(dir, 'cli/index.js');
    } catch {
      // Another package's cache folder.
    }
  }
  return null;
}
const cli = cachedLighthouse();

function lighthouse(args) {
  const spec = cli
    ? { file: process.execPath, args: [cli, ...args], options: {} }
    : spawnSpec('npx', ['-y', `lighthouse@${LIGHTHOUSE}`, ...args]);
  if (!spec) throw new Error('npx not found');
  // Not execFileSync: with --serve this process has to keep draining the servers' output.
  return new Promise((done) => {
    const child = spawn(spec.file, spec.args, {
      ...spec.options,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, CHROME_PATH: CHROME },
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr = (stderr + chunk).slice(-600);
    });
    const timer = setTimeout(() => {
      if (process.platform === 'win32')
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      else child.kill('SIGKILL');
    }, RUN_MS);
    child.on('error', (error) => {
      stderr = error.message;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ code, stderr });
    });
  });
}

/** The first element Lighthouse names anywhere inside an audit's details. */
function selectorIn(value) {
  if (!value || typeof value !== 'object') return null;
  if (typeof value.selector === 'string') return value.selector;
  for (const child of Object.values(value)) {
    const found = selectorIn(child);
    if (found) return found;
  }
  return null;
}

function metrics(r) {
  if (r.runtimeError?.code && r.runtimeError.code !== 'NO_ERROR')
    throw new Error(`${r.runtimeError.code}: ${r.runtimeError.message}`);
  const ms = (id) => Math.round(r.audits[id].numericValue);
  const score = (id) => Math.round(r.categories[id].score * 100);
  const observed = r.audits.metrics?.details?.items?.[0] ?? {};
  const requests = r.audits['network-requests']?.details?.items ?? [];
  const kb = (type) =>
    +(
      requests
        .filter((q) => !type || q.resourceType === type)
        .reduce((sum, q) => sum + (q.transferSize ?? 0), 0) / 1024
    ).toFixed(1);
  const a11y = new Set(r.categories.accessibility.auditRefs.map((x) => x.id));
  return {
    performance: score('performance'),
    accessibility: score('accessibility'),
    fcp_ms: ms('first-contentful-paint'),
    lcp_ms: ms('largest-contentful-paint'),
    si_ms: ms('speed-index'),
    tbt_ms: ms('total-blocking-time'),
    cls: +r.audits['cumulative-layout-shift'].numericValue.toFixed(3),
    observed_fcp_ms: observed.observedFirstContentfulPaint ?? null,
    observed_lcp_ms: observed.observedLargestContentfulPaint ?? null,
    lcp_selector:
      selectorIn(r.audits['lcp-breakdown-insight']?.details) ??
      selectorIn(r.audits['lcp-discovery-insight']?.details) ??
      selectorIn(r.audits['largest-contentful-paint-element']?.details),
    script_kb: kb('Script'),
    document_kb: kb('Document'),
    total_kb: kb(),
    benchmark_index: r.environment.benchmarkIndex,
    a11y_fails: Object.values(r.audits)
      .filter((a) => a.scoreDisplayMode === 'binary' && a.score === 0 && a11y.has(a.id))
      .map((a) => a.id),
  };
}

function median(values) {
  const sorted = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return +value.toFixed(3);
}

/** Numbers by their median; the failed checks of any run; the most frequent LCP element. */
function summary(runs) {
  const ok = runs.filter((r) => !r.error);
  if (!ok.length) return null;
  const result = {};
  for (const [key, value] of Object.entries(ok[0]))
    if (typeof value === 'number' || value === null) result[key] = median(ok.map((r) => r[key]));
  const selectors = ok.map((r) => r.lcp_selector);
  const count = (s) => selectors.filter((other) => other === s).length;
  result.lcp_selector = [...selectors].sort((a, b) => count(b) - count(a))[0];
  result.a11y_fails = [...new Set(ok.flatMap((r) => r.a11y_fails))];
  return result;
}

async function measure(base) {
  const result = {
    at: new Date().toISOString(),
    base,
    lighthouse_version: LIGHTHOUSE,
    runs_per_screen: runCount,
    benchmark_index: null,
    lighthouse: {},
    axe: {},
    bundle: {},
  };
  const benchmarks = [];
  for (const name of names) {
    for (const preset of presets) {
      const runs = [];
      for (let i = 0; i < runCount; i++) {
        const file = join(rawDir, `${name}-${preset}-${i + 1}.json`);
        rmSync(file, { force: true });
        const args = [
          base + ALL[name],
          '--quiet',
          '--output=json',
          `--output-path=${file}`,
          '--only-categories=performance,accessibility',
          '--chrome-flags=--headless=new --no-first-run',
        ];
        if (preset === 'desktop') args.push('--preset=desktop');
        const label = `${name} ${preset} ${i + 1}/${runCount}`;
        try {
          // Windows: Lighthouse can exit 1 on temp cleanup after writing the report.
          const { code, stderr } = await lighthouse(args);
          if (!existsSync(file)) throw new Error(`Lighthouse exit ${code}: ${stderr}`);
          const run = metrics(JSON.parse(readFileSync(file, 'utf8')));
          runs.push(run);
          benchmarks.push(run.benchmark_index);
          console.log(
            `${label}: perf ${run.performance} a11y ${run.accessibility} fcp ${run.fcp_ms} ` +
              `lcp ${run.lcp_ms} si ${run.si_ms} tbt ${run.tbt_ms} cls ${run.cls} ` +
              `observed ${run.observed_fcp_ms}/${run.observed_lcp_ms} js ${run.script_kb} KB ` +
              `doc ${run.document_kb} KB total ${run.total_kb} KB bench ${run.benchmark_index} ` +
              `lcp-el ${run.lcp_selector}`,
          );
        } catch (e) {
          process.exitCode = 1;
          runs.push({ error: String(e.message).slice(0, 600) });
          console.log(`${label}: FAILED ${runs.at(-1).error}`);
        }
      }
      result.lighthouse[`${name}/${preset}`] = { median: summary(runs), runs };
    }
  }
  result.benchmark_index = median(benchmarks);
  if (result.benchmark_index !== null && result.benchmark_index < SLOW_BENCHMARK)
    console.warn(
      `WARNING: median benchmark_index ${result.benchmark_index} is under ${SLOW_BENCHMARK}: ` +
        'the machine was slow or busy, so these figures read low.',
    );

  if (!flags['skip-axe']) result.axe = await axe(base);
  result.bundle = bundle();
  return result;
}

// axe: WCAG 2.1 A/AA, both themes, 1440 px.
async function axe(base) {
  const results = {};
  const browser = await chromium.launch();
  try {
    for (const name of names) {
      for (const theme of ['dark', 'light']) {
        const ctx = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          reducedMotion: 'reduce',
        });
        await ctx.addInitScript((t) => localStorage.setItem('scoutlens-theme', t), theme);
        const page = await ctx.newPage();
        await page.goto(base + ALL[name]);
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(800);
        const r = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        results[`${name}/${theme}`] = r.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
        }));
        console.log(`axe ${name} ${theme}: ${r.violations.length} violations`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
  return results;
}

// Total client JS and CSS of the local build, raw and gzip.
function bundle() {
  const dir = join(webDir, '.next/static');
  if (!existsSync(dir)) return {};
  const sum = (ext) => {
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
  return { js: sum('.js'), css: sum('.css') };
}

try {
  const result = flags.serve
    ? await withServers(({ web }) => measure(web))
    : await measure(process.env.LIVE_URL ?? 'http://localhost:3000');
  writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(`bundle ${JSON.stringify(result.bundle)}`);
  console.log(`benchmark_index ${result.benchmark_index}; written ${out}`);
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
