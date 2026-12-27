import { describe, expect, it } from 'vitest';
import { figure, RATING_UNIT } from './data/figures';
import type { ToolResult } from './results';
import { computedSummary } from './summary';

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

describe('computedSummary', () => {
  it('takes the right plural and leaves bare units out', () => {
    const text = computedSummary([matches], 1_200);
    expect(text).toContain('Testford in 3 matches: 1 win, 2 draws, 0 losses.');
    expect(text).toContain('Goals 4 for and 2 against.');
    expect(computedSummary([report('Alan Testman', 0.61, 91)], 1_200)).toContain(
      '1 non-penalty goal from 2.5 xG.',
    );
  });

  it('states what was found about a player', () => {
    const text = computedSummary([report('Alan Testman', 0.61, 91)], 1_200);
    expect(text).toContain('Alan Testman (Testford, ST) has played 2000 minutes.');
    expect(text).toContain('Strongest: xG per 90 0.61 (91st percentile)');
    expect(text).toContain('Weakest: xA per 90 0.05 (8th percentile).');
  });

  it('words a rating as a score and names the pool of a percentile', () => {
    const rated = result('player_report', {
      name: 'Alan Testman',
      position_rating: {
        rating: figure(76.6, 'Alan Testman rating', RATING_UNIT),
        rank: figure(4, 'Alan Testman rating, rank of 36', 'rank', {
          of: 36,
          pool: 'holding midfielders',
        }),
        between_roles: true,
        other_group: {
          rating: figure(55.2, 'Alan Testman rating', RATING_UNIT),
          rank: figure(3, 'Alan Testman rating, would rank, rank of 32', 'would rank', {
            of: 32,
            pool: 'box-to-box or playmaker midfielders',
          }),
        },
      },
      metric_groups: {
        defending: {
          tackles_won: figure(2.9, 'Alan Testman tackles won per 90', 'per 90', {
            percentile: 95,
            pool: 'holding midfielders',
          }),
        },
      },
    });
    const text = computedSummary([rated], 1_200);
    expect(text).toContain('Rated 77 out of 100, 4th of 36 holding midfielders.');
    expect(text).toContain(
      'Between roles: rated 55 out of 100 as the other kind of midfielder, and would rank 3rd of 32 box-to-box or playmaker midfielders.',
    );
    expect(text).toContain('2.9 (95th percentile among holding midfielders)');
  });

  it('reads a rating list with a place only for the players of that group', () => {
    const list = result('rank_players', {
      players: [
        {
          rank: figure(1, 'Alan Testman rating, rank of 36', 'rank'),
          name: 'Alan Testman',
          team: 'Testford',
          position_rating: { rating: figure(90, 'x', RATING_UNIT) },
        },
        {
          name: 'Bo Sample',
          between_roles: true,
          position_rating: { rating: figure(55, 'y', RATING_UNIT) },
        },
      ],
    });
    expect(computedSummary([list], 1_200)).toBe(
      '1st: Alan Testman (Testford), rated 90 out of 100. Bo Sample is between roles, rated 55 out of 100.',
    );
  });

  it('reads a league place as a place, not as a unit', () => {
    const team = result('team_report', {
      team: 'Testford',
      results: {
        league_position: figure(1, 'Testford league position of 20', 'rank'),
        points: figure(1, 'Testford points', 'points'),
        expected_points: { value: figure(2.5, 'Testford expected points', 'points') },
      },
      drivers: {
        own_finishing: {
          goals: figure(-1, 'Testford goals from their own finishing', 'goals'),
          direction: 'against them',
        },
      },
    });
    const text = computedSummary([team], 1_200);
    expect(text).toContain('Testford: 1st of 20 with 1 point, 2.5 expected.');
    expect(text).toContain('Their own finishing: 1 goal against them.');
    expect(text).not.toMatch(/\d (?:rank|ratio)\b/);
  });

  it('asks which one when a name fits several, and keeps whole sentences within the cap', () => {
    const unclear = result('player_report', {
      ambiguous: {
        query: 'Test',
        candidates: [{ name: 'Alan Testman', team: 'Testford' }, { name: 'Bo Testman' }],
      },
    });
    expect(computedSummary([unclear], 1_200)).toBe(
      'Several names match "Test": Alan Testman (Testford), Bo Testman. Which one did you mean?',
    );
    expect(computedSummary([matches], 60)).toBe('Testford in 3 matches: 1 win, 2 draws, 0 losses.');
  });
});
