import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openDuck, rows } from '../build/duck.ts';
import { schemaStatements } from '../build/build.ts';
import {
  ACTION_TYPES,
  FEATURE_NAMES,
  FEATURE_WIDTH,
  VAEP_EXPORT_DIR,
  actionValues,
  buildFeatures,
  foldOf,
  groupOf,
  mapEvents,
} from './vaep.ts';
import type { Action, RawEvent } from './vaep.ts';
import { applyVaep, loadVaepApplier } from './vaep-apply.ts';
import { createVaepScorer, loadVaepManifest } from './vaep-onnx.ts';

interface Parity {
  tolerance: number;
  events: RawEvent[];
  actions: Action[];
  features: number[][];
  folds: number[];
  p_score: number[];
  p_concede: number[];
  values: { offensive: number[]; defensive: number[]; vaep: number[] };
}

const parity = JSON.parse(readFileSync(join(VAEP_EXPORT_DIR, 'parity.json'), 'utf8')) as Parity;
const maxAbs = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  Math.max(
    ...Array.from({ length: a.length }, (_, i) => Math.abs((a[i] as number) - (b[i] as number))),
  );

describe('VAEP port parity with Python', () => {
  it('maps events to the same actions', () => {
    const actions = mapEvents(parity.events);
    expect(actions).toHaveLength(parity.actions.length);
    for (const [i, a] of actions.entries()) {
      const want = parity.actions[i] as Action;
      expect({ ...a }).toEqual({ ...want });
    }
  });

  it('builds the same features to 1e-5', async () => {
    const manifest = await loadVaepManifest();
    expect([...FEATURE_NAMES]).toEqual(manifest.feature_names);
    const actions = mapEvents(parity.events);
    const f = buildFeatures(actions);
    expect(f.length).toBe(parity.features.length * FEATURE_WIDTH);
    const want = Float64Array.from(parity.features.flat());
    expect(maxAbs(f, want)).toBeLessThan(parity.tolerance);
  });

  it('picks the same fold for every match', () => {
    const k = 5;
    const actions = mapEvents(parity.events);
    expect(actions.map((a) => foldOf(a.match_id, k))).toEqual(parity.folds);
    expect(new Set(parity.folds).size).toBeGreaterThan(1);
  });

  it('scores with the fold models and values the actions to 1e-5', async () => {
    const manifest = await loadVaepManifest();
    const scorer = await createVaepScorer(manifest);
    const actions = mapEvents(parity.events);
    const features = buildFeatures(actions);
    const pScore = new Float64Array(actions.length);
    const pConcede = new Float64Array(actions.length);
    for (let fold = 0; fold < manifest.folds.k; fold++) {
      const idx = parity.folds.flatMap((f, i) => (f === fold ? [i] : []));
      if (idx.length === 0) continue;
      const rowsOf = new Float64Array(idx.length * FEATURE_WIDTH);
      idx.forEach((i, r) =>
        rowsOf.set(
          features.subarray(i * FEATURE_WIDTH, (i + 1) * FEATURE_WIDTH),
          r * FEATURE_WIDTH,
        ),
      );
      const [s, c] = await Promise.all([
        scorer.score('scores', fold, rowsOf),
        scorer.score('concedes', fold, rowsOf),
      ]);
      idx.forEach((i, r) => {
        pScore[i] = s[r] as number;
        pConcede[i] = c[r] as number;
      });
    }
    expect(maxAbs(pScore, parity.p_score)).toBeLessThan(parity.tolerance);
    expect(maxAbs(pConcede, parity.p_concede)).toBeLessThan(parity.tolerance);
    const v = actionValues(actions, pScore, pConcede, manifest.priors, manifest.same_phase_seconds);
    expect(maxAbs(v.offensive, parity.values.offensive)).toBeLessThan(parity.tolerance);
    expect(maxAbs(v.defensive, parity.values.defensive)).toBeLessThan(parity.tolerance);
    expect(maxAbs(v.vaep, parity.values.vaep)).toBeLessThan(parity.tolerance);
  });
});

describe('VAEP rules', () => {
  const base = (over: Partial<Action>): Action => ({
    event_id: 'e',
    match_id: 1,
    idx: 0,
    period: 1,
    time_s: 10,
    team_id: 5,
    player_id: 1,
    type_id: ACTION_TYPES.indexOf('pass'),
    result: 1,
    body: 0,
    x: 50,
    y: 40,
    end_x: 60,
    end_y: 40,
    ...over,
  });

  it('groups every action type', () => {
    for (const t of ACTION_TYPES)
      expect(groupOf(t)).toMatch(/pass|carry|dribble|shot|defend|other/);
  });

  it('resets the before-value after a goal and after a long gap, and uses the priors', () => {
    const shot = ACTION_TYPES.indexOf('shot');
    const corner = ACTION_TYPES.indexOf('corner');
    const actions = [
      base({ idx: 0, type_id: shot }),
      base({ idx: 1, time_s: 12 }),
      base({ idx: 2, time_s: 40, team_id: 6, type_id: corner }),
      base({ idx: 3, time_s: 100, team_id: 6 }),
    ];
    const v = actionValues(
      actions,
      [0.9, 0.2, 0.1, 0.3],
      [0.01, 0.02, 0.03, 0.04],
      { penalty: 0.8, corner: 0.05 },
      10,
    );
    expect(v.offensive[1]).toBeCloseTo(0.2, 12);
    expect(v.offensive[2]).toBeCloseTo(0.1 - 0.05, 12);
    expect(v.offensive[3]).toBeCloseTo(0.3, 12);
    expect(v.vaep[0]).toBeCloseTo(0.9 - 0.01, 12);
  });
});

describe('applyVaep writes one value per action', () => {
  // Values a whole fixture match; about 1.3 s alone, but it passed 5 s when every package's tests ran at once.
  it('matches the mapped actions and the Python values', async () => {
    const duck = await openDuck();
    try {
      const dir = dirname(fileURLToPath(import.meta.url));
      for (const stmt of schemaStatements(
        await readFile(join(dir, '..', '..', 'sql', 'schema.sql'), 'utf8'),
      ))
        await duck.conn.run(stmt);
      const lit = (v: unknown): string =>
        v === null || v === undefined
          ? 'NULL'
          : typeof v === 'string'
            ? `'${v.replaceAll("'", "''")}'`
            : String(v);
      const cols = [
        'event_id',
        'match_id',
        'idx',
        'period',
        'minute',
        'second',
        'team_id',
        'player_id',
        'type',
        'outcome',
        'x',
        'y',
        'end_x',
        'end_y',
        'body_part',
        'pass_type',
        'pass_cross',
        'duel_type',
        'gk_type',
        'card',
      ] as const;
      for (const e of parity.events) {
        await duck.conn.run(
          `INSERT INTO events (${cols.join(', ')}, t_ms, possession) VALUES (${cols.map((c) => lit(e[c])).join(', ')}, 0, 0)`,
        );
        if (e.type === 'Shot')
          await duck.conn.run(
            `INSERT INTO shots (event_id, is_penalty) VALUES (${lit(e.event_id)}, ${e.is_penalty})`,
          );
      }
      const applier = await loadVaepApplier();
      const n = await applyVaep(duck.conn, applier);
      expect(n).toBe(parity.actions.length);
      const got = await rows<{ event_id: string; vaep: number }>(
        duck.conn,
        'SELECT event_id::VARCHAR AS event_id, vaep FROM action_value',
      );
      const byId = new Map(got.map((r) => [r.event_id, r.vaep]));
      parity.actions.forEach((a, i) => {
        expect(byId.get(a.event_id)).toBeCloseTo(parity.values.vaep[i] as number, 5);
      });
    } finally {
      duck.close();
    }
  }, 20_000);
});
