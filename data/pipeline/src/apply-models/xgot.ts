/**
 * Post-shot xG (xGOT): P(goal | on target), scored in the pipeline from the files data/ml exports.
 *
 * Design position: the same spec-driven encoder as xG (xg.ts), with placement features computed
 * from the shot's end point. xGOT is a logistic regression applied from its coefficients, as xG's
 * shipped model is, so there is no ONNX file for it: a 20-term LR does not need a runtime, and the
 * Python/TypeScript parity test (500 synthetic on-target shots, max abs diff < 1e-5) is the proof.
 * It applies only to non-penalty shots that were on target and have a 3D end location; every other
 * shot keeps xgot NULL, never a default.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';
import { encodeShot } from './xg.ts';
import type { XgFeatureSpec, XgShotInput } from './xg.ts';

export const XGOT_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'xgot');

/** StatsBomb outcomes that count as on target (matches `on_target` in data/ml/configs/xgot.yaml). */
export const ON_TARGET_OUTCOMES = ['Goal', 'Saved', 'Saved to Post'] as const;

export interface XgotCoefficients {
  model_id: string;
  kind: 'logistic_regression';
  spec: XgFeatureSpec;
  intercept: number;
  coefficients: Record<string, number>;
  units: string;
}

export function predictXgot(model: XgotCoefficients, shot: XgShotInput): number {
  const features = encodeShot(model.spec, shot);
  let z = model.intercept;
  model.spec.feature_names.forEach((name, i) => {
    const w = model.coefficients[name];
    if (w === undefined) throw new Error(`xGOT coefficient missing for feature ${name}`);
    z += w * (features[i] as number);
  });
  return 1 / (1 + Math.exp(-z));
}

export async function loadXgotCoefficients(
  dir: string = XGOT_EXPORT_DIR,
): Promise<XgotCoefficients> {
  return JSON.parse(await readFile(join(dir, 'coefficients.json'), 'utf8')) as XgotCoefficients;
}
