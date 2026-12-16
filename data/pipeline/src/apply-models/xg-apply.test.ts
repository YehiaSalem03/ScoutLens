import { describe, expect, it } from 'vitest';
import { openDuck, rows } from '../build/duck.ts';
import { applyXg } from './xg-apply.ts';
import type { XgApplier } from './xg-apply.ts';
import { loadXgApplier } from './xg-apply.ts';

describe('applyXg', () => {
  it('writes the applier score onto the matching shot and nothing else', async () => {
    const duck = await openDuck();
    try {
      await duck.conn
        .run(`CREATE TABLE shots (event_id UUID PRIMARY KEY, x DOUBLE, y DOUBLE, body_part TEXT,
        shot_type TEXT, assist_type TEXT, first_time BOOLEAN, under_pressure BOOLEAN, defenders_in_cone INT,
        gk_distance DOUBLE, gk_off_line DOUBLE, is_penalty BOOLEAN, one_on_one BOOLEAN, follows_dribble BOOLEAN,
        deflected BOOLEAN, xg DOUBLE, xg_why VARCHAR)`);
      await duck.conn.run(`INSERT INTO shots VALUES
        ('00000000-0000-0000-0000-000000000001', 108, 40, 'Right Foot', 'Open Play', NULL, false, false, 1, 5, 0.5, false, false, false, false, NULL, NULL),
        ('00000000-0000-0000-0000-000000000002', 100, 30, NULL, NULL, NULL, true, true, NULL, NULL, NULL, false, false, false, false, NULL, NULL)`);
      const applier: XgApplier = {
        modelId: 'xg-test',
        score: (shots) => Promise.resolve(shots.map((s) => s.x / 1000)),
      };
      expect(await applyXg(duck.conn, applier)).toBe(2);
      const out = await rows<{ event_id: string; xg: number }>(
        duck.conn,
        'SELECT event_id::VARCHAR AS event_id, xg FROM shots ORDER BY event_id',
      );
      expect(out.map((r) => r.xg)).toEqual([0.108, 0.1]);
      const why = await rows<{ xg_why: string | null }>(
        duck.conn,
        'SELECT xg_why FROM shots ORDER BY event_id',
      );
      expect(why.map((r) => r.xg_why)).toEqual([null, null]); // the test applier explains nothing
    } finally {
      duck.close();
    }
  });

  it('loads the shipped model and gives every shot a probability', async () => {
    const applier = await loadXgApplier();
    expect(applier.modelId).toMatch(/^xg-(lr|xgb)-[0-9a-f]{8}$/);
    const [p, pen] = await applier.score([
      {
        x: 108,
        y: 40,
        body_part: 'Right Foot',
        shot_type: 'Open Play',
        assist_type: null,
        first_time: false,
        under_pressure: false,
        defenders_in_cone: 1,
        gk_distance: 5,
        gk_off_line: 0.5,
      },
      {
        x: 108,
        y: 40,
        body_part: 'Right Foot',
        shot_type: 'Penalty',
        assist_type: null,
        first_time: false,
        under_pressure: false,
        defenders_in_cone: null,
        gk_distance: null,
        gk_off_line: null,
        is_penalty: true,
      },
    ]);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
    expect(pen).toBeGreaterThan(0.6);
  });
});
