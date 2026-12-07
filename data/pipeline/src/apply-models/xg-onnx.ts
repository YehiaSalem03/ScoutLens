/**
 * XGBoost xG scorer over onnxruntime-node.
 *
 * Design position: onnxruntime-node is imported lazily and only here, so the logistic path
 * and every API image never load the native binary (xG is precomputed into DuckDB; plan D8).
 * Inputs are cast to float32 exactly as the Python reference casts them.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { XG_EXPORT_DIR, encodeShot } from './xg.ts';
import type { XgFeatureSpec, XgShotInput } from './xg.ts';

export interface OnnxXgScorer {
  score(shots: XgShotInput[]): Promise<number[]>;
}

export async function createOnnxXgScorer(
  spec: XgFeatureSpec,
  inputName: string,
  dir: string = XG_EXPORT_DIR,
): Promise<OnnxXgScorer> {
  const ort = await import('onnxruntime-node');
  const session = await ort.InferenceSession.create(await readFile(join(dir, 'model.onnx')));
  const width = spec.feature_names.length;
  return {
    async score(shots) {
      if (shots.length === 0) return [];
      const data = new Float32Array(shots.length * width);
      shots.forEach((shot, row) => data.set(encodeShot(spec, shot), row * width));
      const out = await session.run({
        [inputName]: new ort.Tensor('float32', data, [shots.length, width]),
      });
      const probs = out['probabilities'];
      if (!probs)
        throw new Error(`ONNX output "probabilities" missing; got ${Object.keys(out).join(', ')}`);
      const flat = probs.data as Float32Array;
      return shots.map((_, row) => flat[row * 2 + 1] as number);
    },
  };
}
