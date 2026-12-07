import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  XG_EXPORT_DIR,
  encodeShot,
  goalAngle,
  goalDistance,
  loadXgCoefficients,
  loadXgManifest,
  predictLr,
} from './xg.ts';
import type { XgShotInput } from './xg.ts';

interface Parity {
  tolerance: number;
  shots: XgShotInput[];
  lr: number[];
  xgb: number[];
}

const parity = JSON.parse(readFileSync(join(XG_EXPORT_DIR, 'parity.json'), 'utf8')) as Parity;

describe('xG feature geometry (hand-solved, same cases as the Python tests)', () => {
  it('distance and angle at the penalty spot', async () => {
    const { spec } = await loadXgCoefficients();
    expect(goalDistance(spec, 108, 40)).toBeCloseTo(12, 10);
    expect(goalAngle(spec, 108, 40)).toBeCloseTo(2 * Math.atan(4 / 12), 10);
    expect(goalAngle(spec, 120, 60)).toBeCloseTo(0, 10);
    expect(goalAngle(spec, 120, 40)).toBeCloseTo(Math.PI, 10);
  });

  it('encodes NULLs as unknown, never a default', async () => {
    const { spec } = await loadXgCoefficients();
    const row = encodeShot(spec, {
      x: 100,
      y: 30,
      body_part: null,
      shot_type: 'Open Play',
      assist_type: 'Cross',
      first_time: false,
      under_pressure: true,
      defenders_in_cone: null,
      gk_distance: null,
      gk_off_line: null,
    });
    const at = (n: string) => row[spec.feature_names.indexOf(n)];
    expect(['Right Foot', 'Left Foot', 'Head', 'Other'].map((b) => at(`body_part=${b}`))).toEqual([
      0, 0, 0, 0,
    ]);
    expect(at('ff_missing')).toBe(1);
    expect(at('assist_type=Cross')).toBe(1);
    expect(at('defenders_in_cone')).toBe(spec.impute['defenders_in_cone']);
  });

  it('scores penalties with the recorded constant, not geometry', async () => {
    const model = await loadXgCoefficients();
    const pen = { ...parity.shots[0]!, is_penalty: true };
    expect(predictLr(model, pen)).toBe(model.penalty_xg.value);
    expect(model.penalty_xg.provenance.length).toBeGreaterThan(10);
  });
});

describe('xG logistic-regression parity with Python', () => {
  it('matches 500 synthetic shots to < 1e-5', async () => {
    const model = await loadXgCoefficients();
    expect(parity.shots).toHaveLength(500);
    const maxDiff = Math.max(
      ...parity.shots.map((s, i) => Math.abs(predictLr(model, s) - (parity.lr[i] as number))),
    );
    expect(maxDiff).toBeLessThan(parity.tolerance);
  });

  it('manifest points at a shipped model id that exists', async () => {
    const m = await loadXgManifest();
    expect(Object.values(m.models)).toContain(m.shipped_model_id);
  });
});
