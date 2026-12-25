import { ratingMetricIds, type PositionGroupId, type RatingGroupId } from '@scoutlens/shared';
import { describe, expect, it } from 'vitest';
import type { Db } from '../data/duckdb.service';
import type { PlayerCtx, PlayerMetricRow } from './context';
import { buildKeyMetricsTable } from './key-metrics-table';
import { buildRadar } from './radar';
import { buildRatingCard, widerPoolNote, type PlayerRating } from './rating-card';

/** Invented figures: every metric of the rating sits at 40 among all, and at 70 in the pool. */
const season = (group: RatingGroupId): PlayerMetricRow[] =>
  ratingMetricIds(group).map((metric_id) => ({
    metric_id,
    total: 20,
    per90: 1,
    percentile: 40,
    pool_size: 90,
    shrunk: 1,
    lo: 0.8,
    hi: 1.2,
    pct_lo: 30,
    pct_hi: 50,
  }));

const rating = (group: RatingGroupId, over: Partial<PlayerRating> = {}): PlayerRating => ({
  rating_group: group,
  is_primary: true,
  between_roles: false,
  score: 71,
  defending: group === 'CB' ? 75 : null,
  on_ball: group === 'CB' ? 55 : null,
  rank: 4,
  pool_size: 36,
  metrics: new Map(ratingMetricIds(group).map((id) => [id, { weight: 1, percentile: 70 }])),
  ...over,
});

function ctx(
  positionGroup: PositionGroupId,
  ratings: PlayerRating[],
  options: { minutes?: number; ratedInComp?: number } = {},
): PlayerCtx {
  const rows = season(ratings[0]?.rating_group ?? 'MID6');
  return {
    db: {
      all: async (sql: string) =>
        sql.includes('competitions') ? [{ kind: 'league' }] : [{ n: options.ratedInComp ?? 0 }],
    } as unknown as Db,
    name: 'Invented',
    compSeason: '1_1',
    positionGroup,
    minutes: options.minutes ?? 2000,
    ratings: async () => ratings,
    metrics: async () => rows,
    estimates: async () => [],
  } as unknown as PlayerCtx;
}

describe('buildRatingCard', () => {
  it('gives the score, rank, pool and every stat by weight', async () => {
    const card = (await buildRatingCard(ctx('DM_CM', [rating('MID6')]))).toCard();
    expect(card.kpis).toEqual([
      expect.objectContaining({
        rating_group: 'MID6',
        label: 'Holding midfielder (6)',
        score: 71,
        rank: 4,
        pool_label: '36 holding midfielders',
        parts: [],
      }),
    ]);
    expect(card.rows.map((r) => r['metric_id'])).toEqual(ratingMetricIds('MID6'));
    expect(card.rows[0]).toMatchObject({
      metric_id: 'tackles_won',
      weight: 4,
      percentile: 70,
      pool_label: '36 holding midfielders',
    });
    expect(card.insight).toBe('Rated 4th of 36 holding midfielders.');
    expect(card.caveats.join(' ')).toContain('positioning cannot be seen');
  });

  it('splits a centre-back into Defending and On the ball', async () => {
    const card = (await buildRatingCard(ctx('CB', [rating('CB', { pool_size: 62 })]))).toCard();
    expect(card.kpis[0]!['parts']).toEqual([
      { id: 'defending', label: 'Defending', share: 0.8, score: 75 },
      { id: 'on_ball', label: 'On the ball', share: 0.2, score: 55 },
    ]);
    expect(card.rows.find((r) => r['metric_id'] === 'progressive_passes')!['part_id']).toBe(
      'on_ball',
    );
  });

  it('shows both ranks of a player between roles and says why', async () => {
    const card = (
      await buildRatingCard(
        ctx('DM_CM', [
          rating('MID6', { between_roles: true }),
          rating('MID8', { between_roles: true, is_primary: false, rank: 9, pool_size: 32 }),
        ]),
      )
    ).toCard();
    expect(card.kpis.map((k) => [k['rating_group'], k['rank'], k['is_primary']])).toEqual([
      ['MID6', 4, true],
      ['MID8', 9, false],
    ]);
    expect(card.meta['between_roles']).toBe(true);
    expect(card.caveats.join(' ')).toContain('close to both midfield groups');
  });

  it('gives an unrated player a plain reason', async () => {
    const reason = async (c: PlayerCtx) => (await buildRatingCard(c)).toCard().empty_reason;
    expect(await reason(ctx('ST', []))).toBe('Ratings cover centre-backs and midfielders only.');
    expect(await reason(ctx('CB', [], { minutes: 420 }))).toBe(
      'A rating needs 900 minutes in the season; this player has 420.',
    );
    expect(await reason(ctx('CB', []))).toContain('No centre-backs are rated in this data');
    expect(await reason(ctx('DM_CM', [], { ratedInComp: 36 }))).toContain('lacks figures');
  });
});

describe('a rated player on the other cards', () => {
  it('draws the radar on the rating stats in the pool, every one of them', async () => {
    const card = (await buildRadar(ctx('CB', [rating('CB', { pool_size: 62 })]))).toCard();
    expect(card.rows.map((r) => r['metric_id'])).toEqual(ratingMetricIds('CB'));
    expect(card.rows[0]).toMatchObject({ percentile: 70, pool_label: '62 centre-backs' });
    expect(card.subtitle).toContain('against 62 centre-backs');
  });

  it('names the 6 pool on a midfield table and shows no 80% range', async () => {
    const card = (await buildKeyMetricsTable(ctx('DM_CM', [rating('MID6')]))).toCard();
    expect(card.rows.map((r) => r['metric_id'])).toEqual(ratingMetricIds('MID6'));
    for (const row of card.rows) {
      expect(row).toMatchObject({
        percentile: 70,
        pool_size: 36,
        pool_label: '36 holding midfielders',
      });
      expect(row).not.toHaveProperty('percentile_lo');
      expect(row).not.toHaveProperty('interval_lo');
    }
    expect(card.meta['pool_label']).toBe('36 holding midfielders');
    expect(card.subtitle).toContain('36 holding midfielders');
    expect(card.caveats.join(' ')).toContain('not all midfielders');
  });

  it('keeps the range of a centre-back, whose pool is the position group', async () => {
    const card = (await buildKeyMetricsTable(ctx('CB', [rating('CB')]))).toCard();
    expect(card.rows[0]).toMatchObject({ percentile: 70, percentile_lo: 30, percentile_hi: 50 });
  });

  it('leaves an unrated player on the figures of the position group', async () => {
    const card = (await buildKeyMetricsTable(ctx('DM_CM', []))).toCard();
    expect(card.rows.every((r) => r['percentile'] === 40 && !('pool_label' in r))).toBe(true);
  });

  it('marks the wider pool for a rated midfielder only', async () => {
    expect(await widerPoolNote(ctx('DM_CM', [rating('MID8')]))).toContain('all midfielders');
    expect(await widerPoolNote(ctx('CB', [rating('CB')]))).toBeNull();
    expect(await widerPoolNote(ctx('DM_CM', []))).toBeNull();
  });
});
