#!/usr/bin/env node
/**
 * Writes apps/web/content/methods.json, the data behind the /how-it-works page.
 *
 *   node scripts/methods-sync.mjs           write the file
 *   node scripts/methods-sync.mjs --check   exit 1 if the xG part no longer matches its source
 *
 * Three parts:
 *  - xg: copied from data/ml/reports/xg/metrics.json (committed, so CI can check it), including the
 *    harness numbers (intervals, paired differences, learning curve).
 *  - evals: the summary fields of evals/results/latest*.json and fixtures.json. That folder is
 *    git-ignored, so when it is missing (CI, a fresh clone) the evals already in methods.json are
 *    kept. Only the allow-listed summary fields are copied, never a question or an answer.
 *  - performance: typed in by hand from docs/perf.md; it is kept as it is in the file.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const XG_SOURCE = join(ROOT, 'data/ml/reports/xg/metrics.json');
const EVALS_DIR = join(ROOT, 'evals/results');
const TARGET = join(ROOT, 'apps/web/content/methods.json');

const XG_CONTEXT = [
  'scope',
  'n_train',
  'n_valid',
  'n_test',
  'm_train',
  'm_valid',
  'm_test',
  'penalty_rate',
  'n_penalties_train',
  'winner',
];
const XG_METRICS = ['log_loss', 'brier', 'auc', 'mean_pred', 'goal_rate'];
const XG_BIN = ['n', 'mean_pred', 'observed'];
const EVAL_SUMMARY = [
  'questions',
  'invented_number_rate',
  'invented_answers',
  'forbidden_rate',
  'errors',
  'validator_first_pass_rate',
  'validator_after_repair_rate',
  'tool_selection_f1',
  'answer_coverage',
  'argument_accuracy',
  'fact_recall',
  'pass_k',
  'judge_unsupported_rate',
  'judged_answers',
  'fallback_rate',
  'ai_answers',
  'refusals',
];
const EVAL_CATEGORY = ['questions', 'ai_answers', 'fallbacks', 'refusals', 'tool_f1'];

/** The listed keys of `source` that are present; nothing else is ever copied. */
export function pick(source, keys) {
  const out = {};
  for (const k of keys) if (source && k in source) out[k] = source[k];
  return out;
}

const HARNESS_METRICS = ['log_loss', 'brier', 'auc', 'ece'];
const HARNESS_CI = ['estimate', 'lo', 'hi'];
const HARNESS_DIFF = ['model', 'baseline', 'metric', 'estimate', 'lo', 'hi', 'excludes_zero'];
const HARNESS_CURVE_POINT = ['fraction', 'n_matches', 'mean', 'sd'];

/** The evaluation-harness numbers (intervals, paired differences, learning curve), aggregates only. */
export function buildHarness(h) {
  const ciOf = (block) =>
    Object.fromEntries(
      Object.entries(block.ci).map(([model, per]) => [
        model,
        Object.fromEntries(
          HARNESS_METRICS.filter((m) => m in per).map((m) => [m, pick(per[m], HARNESS_CI)]),
        ),
      ]),
    );
  const curves = h.learning_curve.curves;
  return {
    held_out: {
      n_shots: h.held_out.n_shots,
      n_matches: h.held_out.n_matches,
      n_boot: h.held_out.n_boot,
      ci: ciOf(h.held_out),
      paired_log_loss: h.held_out.paired
        .filter((d) => d.metric === 'log_loss')
        .map((d) => pick(d, HARNESS_DIFF)),
    },
    cv: {
      folds: h.cv.folds,
      n_shots: h.cv.n_shots,
      n_matches: h.cv.n_matches,
      ci: ciOf(h.cv),
    },
    tuning: pick(h.tuning, ['n_trials', 'cv_folds', 'best_cv_log_loss']),
    learning_curve: {
      statsbomb_log_loss: h.learning_curve.statsbomb_log_loss,
      curves: Object.fromEntries(
        Object.entries(curves).map(([model, rows]) => [
          model,
          rows.map((r) => pick(r, HARNESS_CURVE_POINT)),
        ]),
      ),
    },
  };
}

export function buildXg(metrics) {
  const models = {};
  for (const [id, m] of Object.entries(metrics.result.models)) {
    models[id] = {
      metrics: pick(m.metrics, XG_METRICS),
      calibration: m.calibration.map((bin) => pick(bin, XG_BIN)),
    };
  }
  return {
    source: 'data/ml/reports/xg/metrics.json',
    context: pick(metrics.context, XG_CONTEXT),
    n_shots: metrics.result.n_shots,
    models,
    ...(metrics.harness ? { harness: buildHarness(metrics.harness) } : {}),
  };
}

/** `live` runs call the model; `fixtures` replays scripted replies offline. */
function evalLabel(mode, cassetteSource) {
  if (mode === 'live') return 'live';
  return cassetteSource === 'scripted' ? 'offline, scripted' : 'offline, recorded';
}

export function buildEval(file, raw) {
  return {
    run: file.replace(/\.json$/, ''),
    mode: raw.mode,
    label: evalLabel(raw.mode, raw.cassette_source),
    generated_at: raw.generated_at,
    summary: pick(raw.summary, EVAL_SUMMARY),
    by_category: Object.fromEntries(
      Object.entries(raw.by_category ?? {}).map(([k, v]) => [k, pick(v, EVAL_CATEGORY)]),
    ),
  };
}

function readEvals() {
  if (!existsSync(EVALS_DIR)) return null;
  const files = readdirSync(EVALS_DIR)
    .filter((f) => /^latest.*\.json$/.test(f) || f === 'fixtures.json')
    .sort();
  if (files.length === 0) return null;
  return files
    .map((f) => buildEval(f, JSON.parse(readFileSync(join(EVALS_DIR, f), 'utf8'))))
    .sort((a, b) => b.generated_at.localeCompare(a.generated_at));
}

function readExisting() {
  return existsSync(TARGET) ? JSON.parse(readFileSync(TARGET, 'utf8')) : {};
}

/** Typed in by hand from docs/perf.md; update both together. */
const PERFORMANCE = {
  source: 'docs/perf.md',
  measured: '2026-12-08',
  note: 'A local run against the real Premier League 2015/16 data, not a hosting-plan figure.',
  api: {
    warm_p50_ms: [2, 4],
    cold_p99_ms: [12, 44],
    non_2xx: 0,
  },
  lighthouse: {
    accessibility: 100,
    best_practices: 100,
    seo: 100,
    pages: ['Home', 'Profile', 'Compare', 'Team', 'Squad lab', 'Shortlist', 'Replay'],
  },
  known: [
    'Cumulative layout shift is 0.14 to 0.15 on the team page, because its cards load after the page does.',
  ],
};

export function build(existing, xgMetrics, evals) {
  return {
    xg: buildXg(xgMetrics),
    evals: evals ?? existing.evals ?? [],
    performance: existing.performance ?? PERFORMANCE,
  };
}

const serialise = (data) => `${JSON.stringify(data, null, 2)}\n`;

async function formatJson(text) {
  const { format, resolveConfig } = await import('prettier');
  const options = (await resolveConfig(TARGET)) ?? {};
  return format(text, { ...options, parser: 'json' });
}

async function main() {
  const check = process.argv.includes('--check');
  const existing = readExisting();
  const next = build(
    existing,
    JSON.parse(readFileSync(XG_SOURCE, 'utf8')),
    check ? null : readEvals(),
  );
  if (check) {
    if (JSON.stringify(existing.xg) !== JSON.stringify(next.xg)) {
      console.error(
        'apps/web/content/methods.json is out of date with data/ml/reports/xg/metrics.json. Run `pnpm methods:sync` and commit the result.',
      );
      process.exit(1);
    }
    console.log('methods.json: xG part matches its source.');
    return;
  }
  writeFileSync(TARGET, await formatJson(serialise(next)));
  console.log(`wrote ${TARGET} (${next.evals.length} eval runs)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
