import { TUNABLES } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import type { PlayerCtx } from './context';
import { buildPitchCard } from './pitch';

function ctxWith(rows: Record<string, unknown>[], seen: string[] = []): PlayerCtx {
  const db: Db = {
    async all<T>(sql: string) {
      seen.push(sql);
      return rows as T[];
    },
  };
  return {
    db,
    playerId: 1,
    name: 'X',
    compSeason: 'c',
    positionGroup: 'CB',
    minutes: 900,
    metrics: async () => [],
    teamMatches: async () => [],
    similar: async () => {
      throw new Error('not used');
    },
  };
}

describe('pitch cards', () => {
  const cap = TUNABLES.player.pitchMaxRows.value;

  it('states truncation when the season holds more rows than the cap', async () => {
    const seen: string[] = [];
    const rows = Array.from({ length: cap }, (_, i) => ({
      event_id: String(i),
      x: 1,
      y: 1,
      total: 450,
    }));
    const card = (await buildPitchCard(ctxWith(rows, seen), 'passes')).toCard();
    expect(seen[0]).toContain(`LIMIT ${cap}`);
    expect(card.rows).toHaveLength(cap);
    expect(card.rows[0]).not.toHaveProperty('total');
    expect(card.meta).toMatchObject({ total_rows: 450, shown_rows: cap, truncated: true });
    expect(card.caveats.join(' ')).toContain(`Showing ${cap} of 450`);
  });

  it('does not claim truncation when everything fits', async () => {
    const card = (
      await buildPitchCard(ctxWith([{ event_id: 'a', x: 1, y: 1, total: 1 }]), 'defensive')
    ).toCard();
    expect(card.meta['truncated']).toBe(false);
    expect(card.caveats).toEqual([]);
  });

  it('gives an empty card a reason for every row-based kind', async () => {
    for (const kind of ['shots', 'passes', 'defensive'] as const) {
      const card = (await buildPitchCard(ctxWith([]), kind)).toCard();
      expect(card.has_data).toBe(false);
      expect(card.empty_reason).toBeTruthy();
    }
  });
});
