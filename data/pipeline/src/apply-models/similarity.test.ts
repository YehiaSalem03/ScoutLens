import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vectorMetricIds } from '../../../../packages/shared/src/metrics-catalog.ts';
import { rows } from '../build/duck.ts';
import { newDb } from '../transforms/player/test-support.ts';
import {
  applySimilarity,
  loadSimilarity,
  SIMILARITY_EXPORT_DIR,
  similarityIdOf,
  whiten,
} from './similarity.ts';
import type { SimilarityExport } from './similarity.ts';

const NONE = { xg: false, xt: false };

describe('whiten', () => {
  it('multiplies the matrix by the vector', () => {
    expect(
      whiten(
        [1, 2],
        [
          [2, 0],
          [1, 1],
        ],
      ),
    ).toEqual([2, 3]);
  });
});

describe('exported whitening against Python', () => {
  it('reproduces the synthetic parity fixture to 1e-9', async () => {
    const sim = await loadSimilarity();
    expect(sim).toBeDefined();
    const parity = JSON.parse(
      await readFile(join(SIMILARITY_EXPORT_DIR, 'parity.json'), 'utf8'),
    ) as Record<string, { z: number[][]; zw: number[][] }>;
    let checked = 0;
    for (const [group, spec] of Object.entries(sim?.groups ?? {})) {
      const fixture = parity[group];
      expect(fixture).toBeDefined();
      fixture?.z.forEach((z, i) => {
        const got = whiten(z, spec.w);
        got.forEach((v, j) => {
          expect(Math.abs(v - (fixture.zw[i]?.[j] as number))).toBeLessThan(1e-9);
          checked += 1;
        });
      });
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('is symmetric and covers every group with the catalog dimensions', async () => {
    const sim = await loadSimilarity();
    for (const [group, spec] of Object.entries(sim?.groups ?? {})) {
      expect(spec.dims.length).toBe(spec.w.length);
      spec.w.forEach((row, i) =>
        row.forEach((v, j) => expect(Math.abs(v - (spec.w[j]?.[i] as number))).toBeLessThan(1e-7)),
      );
      // dims must be a prefix-compatible list of what the catalog builds (xg and xt both on)
      const built = vectorMetricIds(group as 'ST', { xg: true, xt: true });
      expect(spec.dims).toEqual(built);
    }
  });
});

describe('applySimilarity', () => {
  const stDims = vectorMetricIds('ST', NONE);
  const spec = (dims: string[]): SimilarityExport => ({
    similarity_id: 'sim-test',
    scope: 'test',
    kind: 'noise_whitened_cosine',
    groups: {
      ST: {
        dims,
        n_players: 3,
        w: dims.map((_, i) => dims.map((__, j) => (i === j ? 2 : 0))),
      },
    },
  });

  async function seed() {
    const duck = await newDb();
    const wide = (v: number) => `[${stDims.map(() => v).join(',')}]`;
    await duck.conn.run(
      `INSERT INTO player_vector (comp_season, player_id, position_group, z) VALUES ('c', 1, 'ST', ${wide(1)}), ('c', 2, 'CB', ${wide(1)})`,
    );
    return duck;
  }

  it('stores W z next to z for the fitted group only', async () => {
    const duck = await seed();
    try {
      const res = await applySimilarity(duck.conn, spec(stDims), NONE);
      expect(res).toEqual({ whitened: 1, skippedGroups: [] });
      const out = await rows<{ player_id: number; zw: number[] | null }>(
        duck.conn,
        'SELECT player_id, zw FROM player_vector ORDER BY player_id',
      );
      expect(out[0]?.zw).toEqual(stDims.map(() => 2));
      expect(out[1]?.zw).toBeNull();
    } finally {
      duck.close();
    }
  });

  it('skips a group whose dimensions differ from the fit and clears older values', async () => {
    const duck = await seed();
    try {
      await applySimilarity(duck.conn, spec(stDims), NONE);
      const logs: string[] = [];
      const res = await applySimilarity(
        duck.conn,
        spec(['not_a_metric', ...stDims.slice(1)]),
        NONE,
        (l) => logs.push(l),
      );
      expect(res).toEqual({ whitened: 0, skippedGroups: ['ST'] });
      expect(logs[0]).toContain('skipped ST');
      const [row] = await rows<{ zw: number[] | null }>(
        duck.conn,
        'SELECT zw FROM player_vector WHERE player_id = 1',
      );
      expect(row?.zw).toBeNull();
    } finally {
      duck.close();
    }
  });

  it('reports none when nothing is exported', () => {
    expect(similarityIdOf(undefined)).toBe('none');
    expect(similarityIdOf(spec(stDims))).toBe('sim-test');
  });
});
