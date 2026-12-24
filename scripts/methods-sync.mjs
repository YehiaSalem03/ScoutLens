#!/usr/bin/env node
/**
 * Writes apps/web/content/methods.json, the data behind the /how-it-works page.
 *
 *   node scripts/methods-sync.mjs           write the file
 *   node scripts/methods-sync.mjs --check   exit 1 if the xG or model part no longer matches its source
 *
 * Four parts:
 *  - xg: copied from data/ml/reports/xg/metrics.json (committed, so CI can check it), including the
 *    harness numbers (intervals, paired differences, learning curve).
 *  - models: one entry per model card under data/ml/reports (xG, xGOT, shrinkage, finishing, VAEP, the neural
 *    benchmark, similarity, roles): the headline rows with their intervals, paired differences, learning curve
 *    and a few plain facts, all aggregates read from that model's metrics.json.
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

const REPORTS = join(ROOT, 'data/ml/reports');
const CARD_DIR = 'data/ml/reports';

const readReport = (name) => {
  const file = join(REPORTS, name, 'metrics.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
};
const ci = (e) => ({ estimate: e.estimate, lo: e.lo ?? null, hi: e.hi ?? null });
const point = (estimate) => ({ estimate, lo: null, hi: null });
const diff = (label, d) => ({
  label,
  estimate: d.estimate,
  lo: d.lo,
  hi: d.hi,
  excludes_zero: d.excludes_zero,
});
const curveOf = (series, x) =>
  Object.entries(series).map(([name, rows]) => ({
    name,
    points: rows.map((r) => ({ x: r[x], mean: r.mean, sd: r.sd })),
  }));
const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;
const fixed = (v, digits = 2) => v.toFixed(digits);

const XG_NAMES = {
  logistic_regression: 'Logistic regression',
  xgboost: 'XGBoost',
  xgboost_tuned: 'XGBoost, tuned',
  logistic_regression_v1: 'Logistic regression v1',
  statsbomb_xg: 'StatsBomb xG',
};
const XGOT_NAMES = {
  xgot_lr: 'xGOT (logistic regression)',
  context_only: 'Shot context only',
  statsbomb_recalibrated: 'StatsBomb xG, recalibrated',
  base_rate: 'Base rate',
};
const ACTION_NAMES = {
  prior: 'Prior (base rate)',
  logistic_regression: 'Logistic regression',
  xgboost: 'XGBoost',
  neural: 'Transformer (PyTorch)',
  blend: 'Average of both',
};
const SIM_NAMES = {
  weighted_cosine: 'Weighted cosine (before)',
  cosine: 'Cosine, no weights',
  euclidean: 'Euclidean distance',
  cosine_magnitude: 'Cosine times length ratio',
  pca_whitened_cosine: 'PCA-whitened cosine',
  mahalanobis: 'Mahalanobis distance',
  noise_whitened: 'Noise-whitened distance',
  noise_whitened_cosine: 'Noise-whitened cosine (ships)',
};

function harnessModel(id, m, names, metric) {
  const h = m.harness;
  return {
    id,
    card: `${CARD_DIR}/${id}/model_card.md`,
    metric,
    rows: Object.keys(names)
      .filter((k) => h.held_out.ci[k])
      .map((k) => ({ name: names[k], ...ci(h.held_out.ci[k].log_loss) })),
    paired: h.held_out.paired
      .filter((d) => d.metric === 'log_loss')
      .map((d) => diff(`${names[d.model]} minus ${names[d.baseline]}`, d)),
    curve: {
      xLabel: 'Training matches',
      yLabel: 'Held-out log loss',
      series: curveOf(
        Object.fromEntries(Object.entries(h.learning_curve.curves).map(([k, v]) => [names[k], v])),
        'n_matches',
      ),
    },
    facts: [
      { label: 'Held-out shots', value: String(h.held_out.n_shots) },
      { label: 'Matches', value: String(h.held_out.n_matches) },
    ],
  };
}

/** One entry per model card; a report that is missing is left out, so a partial checkout still builds. */
export function buildModels(read = readReport) {
  const out = [];
  const xg = read('xg');
  if (xg?.harness)
    out.push(
      harnessModel('xg', xg, XG_NAMES, {
        label: 'Held-out log loss',
        direction: 'lower',
        digits: 4,
        percent: false,
      }),
    );
  const xgot = read('xgot');
  if (xgot?.harness)
    out.push(
      harnessModel('xgot', xgot, XGOT_NAMES, {
        label: 'Held-out log loss, on-target shots',
        direction: 'lower',
        digits: 4,
        percent: false,
      }),
    );
  const sh = read('shrinkage');
  if (sh) {
    const ev = sh.evaluation;
    out.push({
      id: 'shrinkage',
      card: `${CARD_DIR}/shrinkage/model_card.md`,
      metric: {
        label: 'Squared error removed out of sample',
        direction: 'higher',
        digits: 1,
        percent: true,
      },
      rows: [{ name: 'Average over all metrics', ...ci(ev.macro_gain) }],
      paired: [],
      curve: null,
      facts: [
        { label: 'Metrics improved', value: `${ev.metrics_improved} of ${ev.metrics_total}` },
        {
          label: `Squad lab ${pct(ev.squad_lab.level)} range covers`,
          value: pct(ev.squad_lab.predictive_coverage),
        },
        {
          label: `Old split-half range (stated ${pct(ev.squad_lab.split_half_stated)}) covered`,
          value: pct(ev.squad_lab.split_half_coverage),
        },
      ],
    });
  }
  const fin = read('finishing');
  if (fin) {
    const o = fin.out_of_sample.log_loss;
    out.push({
      id: 'finishing',
      card: `${CARD_DIR}/finishing/model_card.md`,
      metric: { label: 'Held-out log loss', direction: 'lower', digits: 4, percent: false },
      rows: [
        { name: 'xG only', ...point(o.xg_only) },
        { name: 'xG and position', ...point(o.xg_plus_position) },
        { name: 'xG, position and player', ...point(o.xg_plus_position_and_player) },
      ],
      paired: [],
      curve: null,
      facts: [
        {
          label: 'Players with a distinguishable finishing effect',
          value: String(fin.distinguishable_players),
        },
        { label: 'Player-effect spread, upper 95% bound', value: fixed(fin.tau.upper95, 2) },
      ],
    });
  }
  const vaep = read('vaep');
  if (vaep) {
    const t = vaep.targets;
    const rel = vaep.reliability.metrics;
    out.push({
      id: 'vaep',
      card: `${CARD_DIR}/vaep/model_card.md`,
      metric: {
        label: 'Out-of-fold log loss, P(score)',
        direction: 'lower',
        digits: 4,
        percent: false,
      },
      rows: ['prior', 'logistic_regression', 'xgboost'].map((k) => ({
        name: ACTION_NAMES[k],
        ...ci(t.scores.ci[k].log_loss),
      })),
      paired: [
        // Each target has several baselines (logistic regression, the base rate): name every row
        // from its own model and baseline so no two rows share a label.
        ...t.scores.paired
          .filter((d) => d.metric === 'log_loss')
          .map((d) =>
            diff(`Scoring: ${ACTION_NAMES[d.model]} minus ${ACTION_NAMES[d.baseline]}`, d),
          ),
        ...t.concedes.paired
          .filter((d) => d.metric === 'log_loss')
          .map((d) =>
            diff(`Conceding: ${ACTION_NAMES[d.model]} minus ${ACTION_NAMES[d.baseline]}`, d),
          ),
      ],
      curve: {
        xLabel: 'Training matches',
        yLabel: 'Held-out log loss (scoring)',
        series: curveOf({ XGBoost: vaep.learning_curve.scores }, 'n_matches'),
      },
      facts: [
        { label: 'Actions valued', value: vaep.context.n_actions.toLocaleString('en-GB') },
        {
          label: 'Match-to-match reliability, passes and carries (VAEP, xT)',
          value: `${fixed(rel.vaep_pass_carry.r_half)}, ${fixed(rel.xt_added.r_half)}`,
        },
        {
          label: 'Team-match VAEP against goal difference, r',
          value: fixed(vaep.team_validity.r_goal_difference),
        },
      ],
    });
  }
  const nn = read('nn');
  if (nn) {
    const t = nn.targets.scores;
    out.push({
      id: 'nn',
      card: `${CARD_DIR}/nn/model_card.md`,
      metric: {
        label: 'Out-of-fold log loss, P(score)',
        direction: 'lower',
        digits: 4,
        percent: false,
      },
      rows: ['logistic_regression', 'xgboost', 'neural', 'blend']
        .filter((k) => t.ci[k])
        .map((k) => ({ name: ACTION_NAMES[k], ...ci(t.ci[k].log_loss) })),
      paired: [
        diff('Scoring: transformer minus XGBoost', nn.decision.differences.scores),
        diff('Conceding: transformer minus XGBoost', nn.decision.differences.concedes),
      ],
      curve: {
        xLabel: 'Training matches',
        yLabel: 'Held-out log loss (scoring)',
        series: curveOf(
          {
            XGBoost: nn.learning_curve.xgboost.scores,
            'Transformer (PyTorch)': nn.learning_curve.neural.scores,
          },
          'n_matches',
        ),
      },
      facts: [
        {
          label: 'Shipped',
          value: nn.decision.ship_network ? 'The transformer' : 'XGBoost, not the network',
        },
        { label: 'Training cost against XGBoost', value: `${fixed(nn.cost.ratio, 1)}x` },
        { label: 'Network parameters', value: nn.cost.neural_parameters.toLocaleString('en-GB') },
      ],
    });
  }
  const sim = read('similarity');
  if (sim) {
    const e = sim.evaluation;
    const names = Object.keys(e.models);
    out.push({
      id: 'similarity',
      card: `${CARD_DIR}/similarity/model_card.md`,
      metric: {
        label: 'Recall@5, same player found again',
        direction: 'higher',
        digits: 3,
        percent: false,
      },
      rows: names.map((k) => ({ name: SIM_NAMES[k] ?? k, ...ci(e.models[k].recall['recall@5']) })),
      paired: names
        .filter((k) => e.models[k].paired['recall@5'])
        .map((k) =>
          diff(
            `${SIM_NAMES[k] ?? k} minus ${SIM_NAMES[sim.decision_rule.baseline]}`,
            e.models[k].paired['recall@5'],
          ),
        ),
      curve: {
        xLabel: 'Players used to fit',
        yLabel: 'Recall@5',
        series: curveOf(
          Object.fromEntries(
            Object.entries(sim.learning_curve).map(([k, v]) => [SIM_NAMES[k] ?? k, v]),
          ),
          'n_players',
        ),
      },
      facts: [
        { label: 'Player-seasons', value: String(e.n_players) },
        { label: 'Chance, recall@5', value: fixed(e.chance['recall@5'], 3) },
        {
          label: 'Recall@1, shipped against before',
          value: `${fixed(e.models[e.decision.shipped].recall['recall@1'].estimate, 3)}, ${fixed(e.models[sim.decision_rule.baseline].recall['recall@1'].estimate, 3)}`,
        },
      ],
    });
  }
  const roles = read('roles');
  if (roles) {
    const groups = Object.entries(roles.groups);
    out.push({
      id: 'roles',
      card: `${CARD_DIR}/roles/model_card.md`,
      metric: {
        label: 'Adjusted Rand index of refits (5th to 95th percentile)',
        direction: 'higher',
        digits: 2,
        percent: false,
      },
      rows: groups.map(([g, r]) => ({
        name: `${g}, k = ${r.k}`,
        estimate: r.subsample.ari.mean,
        lo: r.subsample.ari.lo,
        hi: r.subsample.ari.hi,
      })),
      paired: [],
      curve: null,
      facts: [
        {
          label: 'Players with a clear second role',
          value: pct(
            groups.reduce((a, [, r]) => a + r.soft.secondary_share * r.n, 0) /
              groups.reduce((a, [, r]) => a + r.n, 0),
          ),
        },
        { label: 'Player-seasons', value: String(roles.n_player_seasons) },
      ],
    });
  }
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
  measured: '2026-12-24',
  note: 'A local run against the real Premier League 2015/16 data, not a hosting-plan figure.',
  api: {
    warm_p50_ms: [3, 4],
    cold_p99_ms: [104, 192],
    non_2xx: 0,
  },
  lighthouse: {
    accessibility: 100,
    best_practices: 100,
    seo: [91, 100],
    pages: [
      'Home',
      'Player',
      'Report',
      'Similar',
      'Compare',
      'Teams',
      'Team',
      'Matches',
      'Replay',
      'Squad lab',
      'Shortlist',
      'How it works',
      'Case study',
    ],
  },
  known: [
    'The SEO score is 91 on the player, report and team pages because their description arrives after the page head.',
  ],
};

export function build(existing, xgMetrics, evals) {
  return {
    xg: buildXg(xgMetrics),
    models: buildModels(),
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
    if (
      JSON.stringify(existing.xg) !== JSON.stringify(next.xg) ||
      JSON.stringify(existing.models) !== JSON.stringify(next.models)
    ) {
      console.error(
        'apps/web/content/methods.json is out of date with the data/ml/reports metrics.json files. Run `pnpm methods:sync` and commit the result.',
      );
      process.exit(1);
    }
    console.log('methods.json: xG and model parts match their sources.');
    return;
  }
  writeFileSync(TARGET, await formatJson(serialise(next)));
  console.log(`wrote ${TARGET} (${next.evals.length} eval runs)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
