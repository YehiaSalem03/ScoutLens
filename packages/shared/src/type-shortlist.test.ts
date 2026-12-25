import { describe, expect, it } from 'vitest';
import { shortlistByType, type ShortlistPlayer, type ShortlistType } from './type-shortlist';

const type = (
  id: string,
  weights: Record<string, 1 | 2 | 3>,
  floors: Record<string, number> = {},
): ShortlistType => ({
  id,
  weights: Object.entries(weights).map(([metric_id, weight]) => ({
    metric_id,
    weight,
    reason: 'test',
  })),
  thresholds: Object.entries(floors).map(([metric_id, min]) => ({ metric_id, min })),
});

const player = (
  player_id: number,
  percentiles: ShortlistPlayer['percentiles'],
  minutes = 1000,
): ShortlistPlayer => ({ player_id, minutes, percentiles });

const passer = type('passer', { passes: 3, carries: 1 });
const winner = type('winner', { tackles: 1 });

describe('shortlistByType', () => {
  it('scores a type as the weighted average of its percentiles', () => {
    expect(shortlistByType([player(1, { passes: 80, carries: 40 })], [passer], 5)).toEqual([
      { player_id: 1, type_id: 'passer', place: 1, score: 70 },
    ]);
  });

  it('takes the best of each type before the second best of any', () => {
    const players = [
      player(1, { passes: 99, carries: 99, tackles: 1 }),
      player(2, { passes: 98, carries: 98, tackles: 2 }),
      player(3, { passes: 5, carries: 5, tackles: 60 }),
    ];
    const picks = shortlistByType(players, [passer, winner], 3);
    expect(picks.map((p) => [p.player_id, p.type_id, p.place])).toEqual([
      [1, 'passer', 1],
      [3, 'winner', 1],
      [2, 'passer', 2],
    ]);
  });

  it('leaves out a player who misses a floor or lacks the measure that has one', () => {
    const floored = type('floored', { passes: 1 }, { tackles: 40 });
    const players = [
      player(1, { passes: 99, tackles: 39 }),
      player(2, { passes: 98 }),
      player(3, { passes: 97, tackles: null }),
      player(4, { passes: 10, tackles: 40 }),
    ];
    expect(shortlistByType(players, [floored], 5).map((p) => p.player_id)).toEqual([4]);
  });

  it('leaves a missing rate out of the average instead of counting it as zero', () => {
    const picks = shortlistByType(
      [player(1, { passes: null, carries: 60 }), player(2, { passes: 50, carries: 50 })],
      [passer],
      5,
    );
    expect(picks.map((p) => [p.player_id, p.score])).toEqual([
      [1, 60],
      [2, 50],
    ]);
  });

  it('does not list a player with none of the weighted measures', () => {
    expect(shortlistByType([player(1, { tackles: 90 })], [passer], 5)).toEqual([]);
  });

  it('breaks ties on score, then minutes, then the lower player id', () => {
    const players = [
      player(9, { tackles: 50 }, 900),
      player(8, { tackles: 50 }, 2000),
      player(7, { tackles: 50 }, 900),
    ];
    expect(shortlistByType(players, [winner], 5).map((p) => p.player_id)).toEqual([8, 7, 9]);
  });

  it('orders two players at the same place by their scores', () => {
    const picks = shortlistByType(
      [player(1, { passes: 60, carries: 60 }), player(2, { tackles: 90 })],
      [passer, winner],
      5,
    );
    expect(picks.map((p) => p.player_id)).toEqual([2, 1]);
  });

  it('lists a player who is best in two types once, under the higher score', () => {
    const picks = shortlistByType(
      [player(1, { passes: 70, carries: 70, tackles: 90 })],
      [passer, winner],
      5,
    );
    expect(picks).toEqual([{ player_id: 1, type_id: 'winner', place: 1, score: 90 }]);
  });

  it('shows the first type listed when place and score are equal in both', () => {
    const picks = shortlistByType(
      [player(1, { passes: 70, carries: 70, tackles: 70 })],
      [passer, winner],
      5,
    );
    expect(picks[0]?.type_id).toBe('passer');
  });

  it('returns everyone eligible when there are fewer players than the limit', () => {
    expect(shortlistByType([player(1, { tackles: 10 })], [passer, winner], 5)).toHaveLength(1);
    expect(shortlistByType([], [passer, winner], 5)).toEqual([]);
    expect(shortlistByType([player(1, { tackles: 10 })], [], 5)).toEqual([]);
  });
});
