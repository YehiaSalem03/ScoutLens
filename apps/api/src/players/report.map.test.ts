import { TUNABLES } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import { buildShotsFaced, reportMapId } from './report.map';

const dbOf = (rows: Record<string, unknown>[]): Db => ({
  all: <T>() => Promise.resolve(rows as T[]),
});

describe('reportMapId', () => {
  it('chooses the map by position group, shots when there is none', () => {
    expect((['GK', 'CB', 'FB', 'DM_CM', 'AM_W', 'ST', null] as const).map(reportMapId)).toEqual([
      'shots_faced',
      'heatmap',
      'heatmap',
      'heatmap',
      'shot_map',
      'shot_map',
      'shot_map',
    ]);
  });
});

describe('buildShotsFaced', () => {
  it('returns the shots without the running total', async () => {
    const card = await buildShotsFaced(dbOf([{ x: 100, y: 40, total: 1 }]), 1, 'a');
    expect(card).toMatchObject({ id: 'shots_faced', type: 'shot_map', caveats: [] });
    expect(card.rows).toEqual([{ x: 100, y: 40 }]);
    expect(card.meta).toMatchObject({ total_rows: 1, shown_rows: 1, truncated: false });
  });

  it('says why it is empty, and says when shots were left out', async () => {
    const none = await buildShotsFaced(dbOf([]), 1, 'a');
    expect(none.empty_reason).toMatch(/No shots on target faced/);
    const total = TUNABLES.player.pitchMaxRows.value + 5;
    const cut = await buildShotsFaced(dbOf([{ x: 100, total }]), 1, 'a');
    expect(cut.meta).toMatchObject({ total_rows: total, truncated: true });
    expect(cut.caveats[0]).toContain(`of ${total}`);
  });
});
