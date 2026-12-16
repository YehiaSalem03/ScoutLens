import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDuck, rows } from '../build/duck.ts';
import { explainShot, loadXgCoefficients, predictLr } from './xg.ts';
import type { XgShotInput } from './xg.ts';
import { applyXgot, loadXgotApplier } from './xgot-apply.ts';
import { XGOT_EXPORT_DIR, loadXgotCoefficients, predictXgot } from './xgot.ts';

interface Parity {
  tolerance: number;
  shots: XgShotInput[];
  lr: number[];
}

const parity = JSON.parse(readFileSync(join(XGOT_EXPORT_DIR, 'parity.json'), 'utf8')) as Parity;

describe('xGOT parity with Python', () => {
  it('matches 500 synthetic on-target shots to < 1e-5', async () => {
    const model = await loadXgotCoefficients();
    expect(parity.shots).toHaveLength(500);
    const maxDiff = Math.max(
      ...parity.shots.map((s, i) => Math.abs(predictXgot(model, s) - (parity.lr[i] as number))),
    );
    expect(maxDiff).toBeLessThan(parity.tolerance);
  });

  it('refuses a shot with no end point instead of guessing a placement', async () => {
    const model = await loadXgotCoefficients();
    expect(() => predictXgot(model, { ...parity.shots[0]!, end_y: null })).toThrow(/end_y/);
  });

  it('a shot in the corner is worth more than the same shot down the middle at the keeper', async () => {
    const model = await loadXgotCoefficients();
    const base = { ...parity.shots[0]!, end_y: 40, end_z: 1 };
    const corner = predictXgot(model, { ...base, end_y: 43.6, end_z: 0.3 });
    const centre = predictXgot(model, base);
    expect(corner).toBeGreaterThan(centre);
  });
});

describe('xG explanations', () => {
  it('the contributions of every group add up to the shot log-odds', async () => {
    const model = await loadXgCoefficients();
    const shot = { ...parity.shots[3]!, end_y: null, end_z: null };
    const all = explainShot(model, shot, 99);
    expect(all).not.toBeNull();
    const total = all!.top.reduce((sum, f) => sum + f.c, 0);
    const p = predictLr(model, shot);
    const base = all!.base;
    const logit = (v: number): number => Math.log(v / (1 - v));
    // c values are rounded to 3 dp, so allow a small slack per group.
    expect(Math.abs(logit(base) + total - logit(p))).toBeLessThan(0.02);
  });

  it('keeps only the biggest few, and none for a penalty', async () => {
    const model = await loadXgCoefficients();
    const shot = parity.shots[3]!;
    const top = explainShot(model, shot, 3)!.top;
    expect(top).toHaveLength(3);
    expect(Math.abs(top[0]!.c)).toBeGreaterThanOrEqual(Math.abs(top[2]!.c));
    expect(explainShot(model, { ...shot, is_penalty: true })).toBeNull();
  });
});

describe('applyXgot', () => {
  it('scores on-target non-penalty shots only and leaves the rest NULL', async () => {
    const duck = await openDuck();
    try {
      await duck.conn
        .run(`CREATE TABLE shots (event_id UUID PRIMARY KEY, x DOUBLE, y DOUBLE, body_part TEXT,
        shot_type TEXT, assist_type TEXT, first_time BOOLEAN, under_pressure BOOLEAN, defenders_in_cone INT,
        gk_distance DOUBLE, gk_off_line DOUBLE, is_penalty BOOLEAN, outcome TEXT, one_on_one BOOLEAN,
        follows_dribble BOOLEAN, deflected BOOLEAN, end_y DOUBLE, end_z DOUBLE, xgot DOUBLE)`);
      const row = (n: number, outcome: string, pen: boolean, endZ: string): string =>
        `('00000000-0000-0000-0000-00000000000${n}', 108, 40, 'Right Foot', 'Open Play', NULL, false, false, 1, 5, 0.5, ${pen}, '${outcome}', false, false, false, 41, ${endZ}, NULL)`;
      await duck.conn.run(
        `INSERT INTO shots VALUES ${[
          row(1, 'Goal', false, '1.0'),
          row(2, 'Saved', false, '0.5'),
          row(3, 'Blocked', false, 'NULL'),
          row(4, 'Off T', false, '3.0'),
          row(5, 'Goal', true, '1.0'),
        ].join(',')}`,
      );
      const applier = await loadXgotApplier();
      expect(applier.modelId).toMatch(/^xgot-lr-[0-9a-f]{8}$/);
      expect(await applyXgot(duck.conn, applier)).toBe(2);
      const out = await rows<{ xgot: number | null }>(
        duck.conn,
        'SELECT xgot FROM shots ORDER BY event_id',
      );
      expect(out.map((r) => r.xgot !== null)).toEqual([true, true, false, false, false]);
      for (const r of out) if (r.xgot !== null) expect(r.xgot).toBeGreaterThan(0);
    } finally {
      duck.close();
    }
  });
});
