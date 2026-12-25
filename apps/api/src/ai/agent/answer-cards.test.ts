import { describe, expect, it } from 'vitest';
import { answerCards } from './answer-cards';
import { figure } from './data/figures';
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
