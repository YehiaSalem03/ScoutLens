/**
 * Own xG model, evaluated in the pipeline from the files data/ml exports.
 *
 * Design position: the feature encoding is NOT re-specified here. `coefficients.json` carries
 * the ordered feature spec the Python trainer used (ml/xg/features.py), and this module
 * encodes a shot by walking that spec. Two hand-written encoders would drift silently (a swapped
 * one-hot column still produces plausible xG); the parity test against Python predictions on
 * 500 synthetic shots (max abs diff < 1e-5) is what proves this one.
 *
 * Penalties are not scored by geometry: they get the constant recorded in the coefficients
 * file together with its provenance.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REPO_ROOT } from '../paths.ts';

/** Where `python -m ml.xg.run` writes the export (committed, small, derived: no StatsBomb rows). */
export const XG_EXPORT_DIR = join(REPO_ROOT, 'data', 'ml', 'exports', 'xg');

/** The subset of the `shots` table the model reads; NULLs stay null (an absent value is not a default). */
export interface XgShotInput {
  x: number;
  y: number;
  body_part: string | null;
  shot_type: string | null;
  assist_type: string | null;
  first_time: boolean | null;
  under_pressure: boolean | null;
  defenders_in_cone: number | null;
  gk_distance: number | null;
  gk_off_line: number | null;
  is_penalty?: boolean;
}

export interface XgFeatureSpec {
  feature_names: string[];
  numeric: string[];
  impute: Record<string, number>;
  categorical: Record<string, string[]>;
  geometry: { pitch_length: number; goal_centre_y: number; goal_half_width: number };
}

export interface XgCoefficients {
  model_id: string;
  kind: 'logistic_regression';
  spec: XgFeatureSpec;
  intercept: number;
  coefficients: Record<string, number>;
  penalty_xg: { value: number; provenance: string };
}

export interface XgManifest {
  winner: 'lr' | 'xgb';
  models: { lr: string; xgb: string };
  shipped_model_id: string;
  onnx_input: string;
}

/** Yards from the shot to the centre of the goal mouth. */
export function goalDistance(spec: XgFeatureSpec, x: number, y: number): number {
  const g = spec.geometry;
  return Math.hypot(g.pitch_length - x, y - g.goal_centre_y);
}

/**
 * Angle in radians the goal mouth subtends at the shot: tan(a) = 8 dx / (dx^2 + dy^2 - 16).
 * atan2 keeps it defined on and behind the goal line, matching the Python trainer.
 */
export function goalAngle(spec: XgFeatureSpec, x: number, y: number): number {
  const g = spec.geometry;
  const dx = g.pitch_length - x;
  const dy = y - g.goal_centre_y;
  const w = g.goal_half_width;
  return Math.atan2(2 * w * dx, dx * dx + dy * dy - w * w);
}

/** Encodes one shot in `spec.feature_names` order (float64; cast to float32 for ONNX). */
export function encodeShot(spec: XgFeatureSpec, shot: XgShotInput): number[] {
  const numeric: Record<string, number> = {
    distance: goalDistance(spec, shot.x, shot.y),
    angle: goalAngle(spec, shot.x, shot.y),
    first_time: shot.first_time ? 1 : 0,
    under_pressure: shot.under_pressure ? 1 : 0,
    // One flag for "no freeze frame": StatsBomb either has the frame for a shot or not.
    ff_missing: shot.gk_distance === null ? 1 : 0,
    defenders_in_cone: shot.defenders_in_cone ?? spec.impute['defenders_in_cone'] ?? 0,
    gk_distance: shot.gk_distance ?? spec.impute['gk_distance'] ?? 0,
    gk_off_line: shot.gk_off_line ?? spec.impute['gk_off_line'] ?? 0,
  };
  const categorical: Record<string, string | null> = {
    body_part: shot.body_part,
    shot_type: shot.shot_type,
    assist_type: shot.assist_type,
  };
  return spec.feature_names.map((name) => {
    const eq = name.indexOf('=');
    if (eq === -1) {
      const v = numeric[name];
      if (v === undefined) throw new Error(`xG spec names an unknown numeric feature: ${name}`);
      return v;
    }
    return categorical[name.slice(0, eq)] === name.slice(eq + 1) ? 1 : 0;
  });
}

/** Logistic-regression probability for one shot (penalties get the recorded constant). */
export function predictLr(model: XgCoefficients, shot: XgShotInput): number {
  if (shot.is_penalty) return model.penalty_xg.value;
  const features = encodeShot(model.spec, shot);
  let z = model.intercept;
  model.spec.feature_names.forEach((name, i) => {
    const w = model.coefficients[name];
    if (w === undefined) throw new Error(`coefficient missing for feature ${name}`);
    z += w * (features[i] as number);
  });
  return 1 / (1 + Math.exp(-z));
}

export async function loadXgCoefficients(dir: string = XG_EXPORT_DIR): Promise<XgCoefficients> {
  return JSON.parse(await readFile(join(dir, 'coefficients.json'), 'utf8')) as XgCoefficients;
}

export async function loadXgManifest(dir: string = XG_EXPORT_DIR): Promise<XgManifest> {
  return JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as XgManifest;
}
