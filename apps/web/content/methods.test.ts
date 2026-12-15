import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { methodsSchema, orderedModels, methods } from '@/components/methods/methods-data';
// @ts-expect-error -- a plain Node script with no type declarations.
import { build, buildEval, buildXg, pick } from '../../../scripts/methods-sync.mjs';

describe('methods-sync', () => {
  it('pick copies only the listed keys', () => {
    expect(pick({ a: 1, b: 2, c: 3 }, ['a', 'c', 'z'])).toEqual({ a: 1, c: 3 });
  });

  it('copies only the allowed fields of an eval run, never an answer or a question', () => {
    const run = buildEval('latest-x.json', {
      mode: 'live',
      generated_at: '2026-12-15T08:00:00.000Z',
      cassette_source: 'none',
      summary: { questions: 3, invented_number_rate: 0, secret_answer: 'text' },
      by_category: {
        search: {
          questions: 3,
          ai_answers: 3,
          fallbacks: 0,
          refusals: 0,
          tool_f1: 1,
          answers: ['x'],
        },
      },
      failures: [{ answer: 'text' }],
      questions: [{ id: 'q1', answer: 'text' }],
    });
    expect(Object.keys(run).sort()).toEqual([
      'by_category',
      'generated_at',
      'label',
      'mode',
      'run',
      'summary',
    ]);
    expect(run.summary).toEqual({ questions: 3, invented_number_rate: 0 });
    expect(run.by_category.search).toEqual({
      questions: 3,
      ai_answers: 3,
      fallbacks: 0,
      refusals: 0,
      tool_f1: 1,
    });
    expect(JSON.stringify(run)).not.toContain('text');
    expect(run.label).toBe('live');
  });

  it('labels a scripted offline run', () => {
    const run = buildEval('fixtures.json', {
      mode: 'fixtures',
      cassette_source: 'scripted',
      generated_at: 'x',
      summary: {},
    });
    expect(run.label).toBe('offline, scripted');
  });

  it('copies only the allowed xG fields', () => {
    const xg = buildXg({
      context: { scope: 'pl1516', n_train: 1, winner: 'm', private_note: 'x' },
      result: {
        n_shots: 5,
        models: {
          m: {
            metrics: { log_loss: 1, extra: 2 },
            calibration: [{ n: 1, mean_pred: 0.1, observed: 0.2, junk: 1 }],
          },
        },
      },
      xgb_params: { secret: 1 },
    });
    expect(xg.context).toEqual({ scope: 'pl1516', n_train: 1, winner: 'm' });
    expect(xg.models.m.metrics).toEqual({ log_loss: 1 });
    expect(xg.models.m.calibration[0]).toEqual({ n: 1, mean_pred: 0.1, observed: 0.2 });
    expect(JSON.stringify(xg)).not.toContain('xgb_params');
  });

  it('keeps the evals and the hand-entered figures already in the file when no new runs exist', () => {
    const existing = { evals: [{ run: 'old' }], performance: { measured: 'kept' } };
    const out = build(existing, { context: {}, result: { n_shots: 0, models: {} } }, null);
    expect(out.evals).toEqual([{ run: 'old' }]);
    expect(out.performance).toEqual({ measured: 'kept' });
  });
});

describe('content/methods.json', () => {
  it('matches the page schema', () => {
    expect(() => methodsSchema.parse(methods)).not.toThrow();
    expect(methods.xg.n_shots).toBeGreaterThan(0);
  });

  it('keeps the xG part in step with its source report', () => {
    const source = JSON.parse(
      readFileSync(resolve(__dirname, '../../../data/ml/reports/xg/metrics.json'), 'utf8'),
    );
    expect(JSON.parse(JSON.stringify(buildXg(source)))).toEqual(
      JSON.parse(readFileSync(resolve(__dirname, 'methods.json'), 'utf8')).xg,
    );
  });

  it('lists the winner first and the yardstick last', () => {
    const ids = orderedModels(methods.xg);
    expect(ids[0]).toBe(methods.xg.context.winner);
    expect(ids[ids.length - 1]).toBe('statsbomb_xg');
  });
});
