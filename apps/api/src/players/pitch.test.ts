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
    estimates: async () => [],
    ratings: async () => [],
    teamMatches: async () => [],
    ballSpeed: async () => ({ runs: 0, profiled: false, figure: null, z: null, scaled: null }),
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
    for (const kind of ['shots', 'passes', 'creation', 'defensive'] as const) {
      const card = (await buildPitchCard(ctxWith([]), kind)).toCard();
      expect(card.has_data).toBe(false);
      expect(card.empty_reason).toBeTruthy();
    }
  });

  it('reads the progressive flag from events for the pass map', async () => {
    const seen: string[] = [];
    await buildPitchCard(ctxWith([], seen), 'passes');
    expect(seen[0]).toContain('is_progressive');
  });

  it('draws chances created from passes that led to a shot, marking assists and big chances', async () => {
    const seen: string[] = [];
    const rows = [
      {
        event_id: 'a',
        x: 90,
        y: 30,
        end_x: 108,
        end_y: 40,
        shot_xg: 0.5,
        is_assist: true,
        is_big_chance: true,
        total: 1,
      },
    ];
    const card = (await buildPitchCard(ctxWith(rows, seen), 'creation')).toCard();
    expect(seen[0]).toContain('s.key_pass_id');
    expect(seen[0]).toContain(String(TUNABLES.match.bigChanceXg.value));
    expect(card.id).toBe('chances_created');
    expect(card.type).toBe('pass_map');
    expect(card.rows[0]).toMatchObject({ is_assist: true, is_big_chance: true, shot_xg: 0.5 });
  });
});
