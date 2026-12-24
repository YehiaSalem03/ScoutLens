/**
 * The shape of content/methods.json, which `pnpm methods:sync` writes (scripts/methods-sync.mjs).
 * The page reads the file through this schema, so a hand edit that breaks the shape fails the
 * unit test and the build instead of rendering NaN.
 */
import { z } from 'zod';
import raw from '@/content/methods.json';

const xgMetrics = z.object({
  log_loss: z.number(),
  brier: z.number(),
  auc: z.number(),
  mean_pred: z.number(),
  goal_rate: z.number(),
});

const calibrationBin = z.object({ n: z.number(), mean_pred: z.number(), observed: z.number() });

/** A figure a run may not have measured (for example a rate over zero answers). */
const nullableNumber = z.number().nullable();

const evalSummary = z.object({
  questions: z.number(),
  invented_number_rate: nullableNumber,
  invented_answers: nullableNumber,
  forbidden_rate: nullableNumber,
  errors: nullableNumber,
  validator_first_pass_rate: nullableNumber,
  validator_after_repair_rate: nullableNumber,
  tool_selection_f1: nullableNumber,
  answer_coverage: nullableNumber,
  argument_accuracy: nullableNumber,
  fact_recall: nullableNumber,
  fallback_rate: nullableNumber,
  ai_answers: nullableNumber,
  refusals: nullableNumber,
});

const interval = z.object({
  estimate: z.number(),
  lo: z.number().nullable(),
  hi: z.number().nullable(),
});

const modelEntry = z.object({
  id: z.string(),
  card: z.string(),
  metric: z.object({
    label: z.string(),
    direction: z.enum(['lower', 'higher']),
    digits: z.number().int(),
    percent: z.boolean(),
  }),
  rows: z.array(interval.extend({ name: z.string() })),
  paired: z.array(
    z.object({
      label: z.string(),
      estimate: z.number(),
      lo: z.number(),
      hi: z.number(),
      excludes_zero: z.boolean(),
    }),
  ),
  curve: z
    .object({
      xLabel: z.string(),
      yLabel: z.string(),
      series: z.array(
        z.object({
          name: z.string(),
          points: z.array(z.object({ x: z.number(), mean: z.number(), sd: z.number() })),
        }),
      ),
    })
    .nullable(),
  facts: z.array(z.object({ label: z.string(), value: z.string() })),
});

export const methodsSchema = z.object({
  models: z.array(modelEntry),
  xg: z.object({
    source: z.string(),
    context: z.object({
      scope: z.string(),
      n_train: z.number(),
      n_valid: z.number(),
      n_test: z.number(),
      m_train: z.number(),
      m_valid: z.number(),
      m_test: z.number(),
      winner: z.string(),
    }),
    n_shots: z.number(),
    models: z.record(
      z.string(),
      z.object({ metrics: xgMetrics, calibration: z.array(calibrationBin) }),
    ),
  }),
  evals: z.array(
    z.object({
      run: z.string(),
      mode: z.string(),
      label: z.string(),
      generated_at: z.string(),
      summary: evalSummary,
      by_category: z.record(
        z.string(),
        z.object({
          questions: z.number(),
          ai_answers: z.number(),
          fallbacks: z.number(),
          refusals: z.number(),
          tool_f1: nullableNumber,
        }),
      ),
    }),
  ),
  performance: z.object({
    source: z.string(),
    measured: z.string(),
    note: z.string(),
    api: z.object({
      warm_p50_ms: z.tuple([z.number(), z.number()]),
      cold_p99_ms: z.tuple([z.number(), z.number()]),
      non_2xx: z.number(),
    }),
    lighthouse: z.object({
      accessibility: z.number(),
      best_practices: z.number(),
      seo: z.tuple([z.number(), z.number()]),
      pages: z.array(z.string()),
    }),
    known: z.array(z.string()),
  }),
});

export type Methods = z.infer<typeof methodsSchema>;
export type EvalRun = Methods['evals'][number];
export type ModelEntry = z.infer<typeof modelEntry>;
export type CalibrationBin = z.infer<typeof calibrationBin>;

export const methods: Methods = methodsSchema.parse(raw);

/** Model ids in the order the page lists them: ScoutLens's two models, then the yardstick. */
export function orderedModels(m: Methods['xg']): string[] {
  const ids = Object.keys(m.models);
  const rank = (id: string) => (id === 'statsbomb_xg' ? 2 : id === m.context.winner ? 0 : 1);
  return ids.sort((a, b) => rank(a) - rank(b));
}
