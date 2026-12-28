/**
 * The ten VAEP classifiers (P(score) and P(concede), one per fold) over onnxruntime-node.
 *
 * Design position: onnxruntime-node is imported lazily, like the xG one, so only the data build ever loads the native
 * binary. A match is scored by the model of its fold, which never saw that match (cross-fitting), so the values that
 * reach the product are out of fold.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FEATURE_WIDTH, VAEP_EXPORT_DIR } from './vaep.ts';

export interface VaepManifest {
  model_id: string;
  scope: string;
  horizon: number;
  same_phase_seconds: number;
  folds: { k: number; rule: string };
  onnx_input: string;
  models: { scores: string[]; concedes: string[] };
  priors: { penalty: number; corner: number };
  feature_names: string[];
  action_types: string[];
  n_actions: number;
}

export async function loadVaepManifest(dir: string = VAEP_EXPORT_DIR): Promise<VaepManifest> {
  return JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as VaepManifest;
}

export type VaepTarget = 'scores' | 'concedes';

export interface VaepScorer {
  /** Probabilities of `rows` feature rows (row-major, FEATURE_WIDTH wide, float64) from the model of `fold`. */
  score(target: VaepTarget, fold: number, features: Float64Array): Promise<Float64Array>;
}

export async function createVaepScorer(
  manifest: VaepManifest,
  dir: string = VAEP_EXPORT_DIR,
): Promise<VaepScorer> {
  if (manifest.feature_names.length !== FEATURE_WIDTH)
    throw new Error(
      `VAEP manifest has ${manifest.feature_names.length} features, the port builds ${FEATURE_WIDTH}`,
    );
  const ort = await import('onnxruntime-node');
  const sessions = new Map<string, Awaited<ReturnType<typeof ort.InferenceSession.create>>>();
  const session = async (target: VaepTarget, fold: number) => {
    const key = `${target}:${fold}`;
    let s = sessions.get(key);
    if (!s) {
      const file = manifest.models[target][fold];
      if (!file) throw new Error(`no ${target} model for fold ${fold}`);
      s = await ort.InferenceSession.create(await readFile(join(dir, file)));
      sessions.set(key, s);
    }
    return s;
  };
  return {
    async score(target, fold, features) {
      const rows = features.length / FEATURE_WIDTH;
      if (rows === 0) return new Float64Array(0);
      const input = Float32Array.from(features);
      const out = await (
        await session(target, fold)
      ).run({
        [manifest.onnx_input]: new ort.Tensor('float32', input, [rows, FEATURE_WIDTH]),
      });
      const probs = out['probabilities'];
      if (!probs)
        throw new Error(`ONNX output "probabilities" missing; got ${Object.keys(out).join(', ')}`);
      const flat = probs.data as Float32Array;
      const p = new Float64Array(rows);
      for (let r = 0; r < rows; r++) p[r] = flat[r * 2 + 1] as number;
      return p;
    },
  };
}
