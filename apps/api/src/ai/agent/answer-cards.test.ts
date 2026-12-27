import { describe, expect, it } from 'vitest';
import { answerCards } from './answer-cards';
import { figure, RATING_UNIT } from './data/figures';
import type { ToolResult } from './results';

// Invented players, teams and figures throughout.
function result(tool: string, data: Record<string, unknown>, extra = {}): ToolResult {
  return {
    handle: 'q1',
    tool,
    args: {},
    title: `title of ${tool}`,
    summary: null,
    data,
    entities: [],
    cards: [],
    caveats: [],
    ...extra,
  };
}

const report = (name: string, npxg: number, percentile: number) =>
  result('player_report', {
    name,
    team: 'Testford',
    position: 'ST',
    age: figure(24, `${name} age at the season start`, 'years'),
    minutes: figure(2000, `${name} minutes`, 'minutes'),
    metric_groups: {
      scoring: {
        npxg: figure(npxg, `${name} xG per 90`, 'per 90', { percentile }),
        np_shots: figure(3.1, `${name} shots per 90`, 'per 90', { percentile: 55 }),
      },
      creating: { xa: figure(0.05, `${name} xA per 90`, 'per 90', { percentile: 8 }) },
    },
    finishing: {
      non_penalty_goals: figure(1, `${name} non-penalty goals`, 'goals'),
      non_penalty_xg: figure(2.5, `${name} non-penalty xG`, 'xG'),
    },
  });

const matches = result('find_matches', {
  team: 'Testford',
  totals: {
    wins: figure(1, 'Testford wins', 'wins'),
    draws: figure(2, 'Testford draws', 'draws'),
    losses: figure(0, 'Testford losses', 'losses'),
    goals_for: figure(4, 'Testford goals for', 'goals'),
    goals_against: figure(2, 'Testford goals against', 'goals'),
  },
  matches: [1, 2, 3].map((i) => ({ opponent: `Rival ${i}`, venue: 'home' })),
});

describe('answerCards', () => {
  it('lines two reports up as one comparison', () => {
    const [card] = answerCards([report('Alan Testman', 0.61, 91), report('Bo Sample', 0.3, 40)]);
    expect(card).toMatchObject({ id: 'compare_players', type: 'table', has_data: true });
    expect(card?.rows).toContainEqual({
      measure: 'xG per 90',
      c0: '0.61 (91st)',
      c1: '0.3 (40th)',
    });
  });

  const rating = (name: string, score: number, rank: number) => ({
    rating: figure(score, `${name} rating`, RATING_UNIT),
    rank: figure(rank, `${name} rating, rank of 36`, 'rank', { of: 36 }),
  });
  const tackles = (name: string, pool: string) =>
    figure(2.9, `${name} tackles won per 90`, 'per 90', { percentile: 95, pool });

  it('compares ratings and ranks, and names the pool of a percentile', () => {
    const rated = (name: string, score: number, rank: number, pool: string) =>
      result('player_report', {
        name,
        position_rating: rating(name, score, rank),
        metric_groups: { defending: { tackles_won: tackles(name, pool) } },
      });
    const [card] = answerCards([
      rated('Alan Testman', 76.6, 4, 'holding midfielders'),
      rated('Bo Sample', 60, 11, 'box-to-box or playmaker midfielders'),
    ]);
    expect(card?.rows).toEqual(
      expect.arrayContaining([
        { measure: 'Rating', c0: '77', c1: '60' },
        { measure: 'Rating rank', c0: '4th of 36', c1: '11th of 36' },
        { measure: 'tackles won per 90', c0: '2.9 (95th among 6s)', c1: '2.9 (95th among 8s)' },
      ]),
    );
  });

  it('gives a rating list no rank for a player of the other group', () => {
    const list = result('rank_players', {
      players: [
        {
          rank: figure(1, 'Alan Testman rating, rank of 36', 'rank'),
          name: 'Alan Testman',
          position_rating: rating('Alan Testman', 90, 1),
        },
        { name: 'Bo Sample', position_rating: { rating: figure(55, 'x', RATING_UNIT) } },
      ],
    });
    const [card] = answerCards([list]);
    expect(card?.rows).toMatchObject([
      { rank: '1', player: 'Alan Testman', rating: '90' },
      { rank: null, player: 'Bo Sample', rating: '55' },
    ]);
  });

  it('draws a ranking and a match list, and at most two cards', () => {
    const ranking = result('rank_teams', {
      measure: 'PPDA',
      best_first: [{ rank: figure(1, 'PPDA, league rank of 2', 'rank'), team: 'Testford' }],
    });
    expect(answerCards([ranking]).map((c) => c.id)).toEqual(['rank_teams']);
    expect(answerCards([ranking, matches, report('Alan Testman', 0.6, 91)])).toHaveLength(2);
    expect(answerCards([report('Alan Testman', 0.6, 91)])).toEqual([]);
  });
});
