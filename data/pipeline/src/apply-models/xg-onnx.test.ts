import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createOnnxXgScorer } from './xg-onnx.ts';
import { XG_EXPORT_DIR, loadXgCoefficients, loadXgManifest } from './xg.ts';
import type { XgShotInput } from './xg.ts';

const parity = JSON.parse(readFileSync(join(XG_EXPORT_DIR, 'parity.json'), 'utf8')) as {
  tolerance: number;
  shots: XgShotInput[];
  xgb: number[];
};

describe('xG XGBoost ONNX parity with Python', () => {
  it('onnxruntime-node matches predict_proba on 500 synthetic shots to < 1e-5', async () => {
    const { spec } = await loadXgCoefficients();
    const manifest = await loadXgManifest();
    const scorer = await createOnnxXgScorer(spec, manifest.onnx_input);
    const scores = await scorer.score(parity.shots);
    expect(scores).toHaveLength(500);
    const maxDiff = Math.max(...scores.map((p, i) => Math.abs(p - (parity.xgb[i] as number))));
    expect(maxDiff).toBeLessThan(parity.tolerance);
  });
});
