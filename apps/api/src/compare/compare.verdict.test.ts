import { describe, expect, it } from 'vitest';
import type { ComparedPlayer, MetricRow } from './compare.cards';
import {
  buildPlayerContext,
  isLuckHeavy,
  luckHeavyMetrics,
  type PlayerFacts,
} from './compare.context';
import { buildVerdict, familyScores } from './compare.verdict';

const row = (id: string, percentile: number | null): [string, MetricRow] => [
  id,
  { metric_id: id, total: 1, per90: 1, percentile, pool_size: 40 },
];

const player = (
  id: number,
  name: string,
  group: ComparedPlayer['positionGroup'],
  pcts: Record<string, number | null>,
  over: Partial<ComparedPlayer> = {},
): ComparedPlayer => ({
  playerId: id,
  name,
  shortName: name.split(' ').at(-1) ?? name,
  teamName: null,
  compSeason: 'c',
  positionGroup: group,
  roleLabel: null,
  minutes: 1000,
  ageAtStart: 24.26,
  metrics: new Map(Object.entries(pcts).map(([k, v]) => row(k, v))),
  ...over,
});

const striker = player(1, 'Sergio Agüero', 'ST', {
  np_goals: 95,
  npxg: 90,
  xa: 40,
  key_passes: 50,
  progressive_passes: 20,
  tackles_won: 10,
  interceptions: 20,
});
const winger = player(2, 'Jamie Vardy', 'ST', {
  np_goals: 70,
  npxg: 75,
  xa: 80,
  key_passes: 85,
  progressive_passes: 60,
  tackles_won: 30,
  interceptions: 25,
});

describe('familyScores', () => {
  it('averages the percentiles of the metrics in each family and skips null percentiles', () => {
    const scores = familyScores(player(1, 'A B', 'ST', { np_goals: 100, npxg: 50, xa: null }));
    expect(scores).toEqual([{ family: 'shooting', pct: 75 }]);
  });
});

describe('buildVerdict', () => {
  it('names each players best and weakest two families, in words with their percentile', () => {
    const v = buildVerdict([striker, winger]);
    const first = v.per_player[0]!;
    expect(first.player_id).toBe(1);
    expect(first.best).toEqual(['Shooting (93rd percentile)', 'Chance creation (45th percentile)']);
    expect(first.weakest[0]).toContain('Defending');
    expect(first.weakest).toHaveLength(2);
    // No family is in both lists.
    expect(first.best.some((b) => first.weakest.includes(b))).toBe(false);
  });

  it('writes one "pick X if you need" line for each player that clearly leads a family', () => {
    const v = buildVerdict([striker, winger]);
    expect(v.lines).toContain('Pick Sergio Agüero if you need a threat in front of goal.');
    expect(v.lines.find((l) => l.startsWith('Pick Jamie Vardy'))).toContain(
      'someone who creates chances for others',
    );
  });

  it('names no winner when every family is within the margin, and says so', () => {
    const a = player(1, 'A One', 'ST', { np_goals: 60, xa: 60 });
    const b = player(2, 'B Two', 'ST', { np_goals: 62, xa: 58 });
    const v = buildVerdict([a, b]);
    expect(v.lines).toHaveLength(1);
    expect(v.lines[0]).toMatch(/^No clear winner/);
  });

  it('warns that mixed position groups are each ranked against their own', () => {
    const cb = player(3, 'C Back', 'CB', { tackles_won: 90, interceptions: 90 });
    const v = buildVerdict([striker, cb]);
    expect(v.lines.at(-1)).toMatch(/different positions/);
  });
});

describe('buildPlayerContext', () => {
  const facts = (over: Partial<PlayerFacts> = {}): PlayerFacts => ({
    teamMatches: 38,
    apps: 15,
    starts: 13,
    injurySubs: 1,
    penalties: 2,
    npShots: 30,
    npxg: 8,
    teamNpShots: 300,
    teamNpxg: 40,
    state: {
      winning: new Map([['npxg', 0.5]]),
      drawing: new Map([['npxg', null]]),
      losing: new Map(),
    },
    stateMinutes: { winning: 400.4, drawing: 300, losing: 100 },
    minutesToReliable: new Map([
      ['np_goals', 13575],
      ['clearances', 545],
      ['tackles', 600],
      ['xa', null],
    ]),
    rHalf: new Map([['xa', -0.1]]),
    ...over,
  });

  it('counts missed matches, shares, age and the game-state split, rounded', () => {
    const ctx = buildPlayerContext(player(1, 'A B', 'ST', {}, { minutes: 1100, facts: facts() }), [
      'np_goals',
    ]);
    expect(ctx).toMatchObject({
      apps: 15,
      starts: 13,
      team_matches: 38,
      missed: 23,
      injury_subs: 1,
      penalties: 2,
      age_at_start: 24.3,
      npxg_share: 0.2,
      shots_share: 0.1,
    });
    expect(ctx?.minutes_share).toBeCloseTo(1100 / (38 * 90), 3);
    expect(ctx?.state.winning['npxg']).toBe(0.5);
    expect(ctx?.state.drawing['npxg']).toBeNull();
    expect(ctx?.state.losing['npxg']).toBeNull();
    expect(ctx?.state_minutes.winning).toBe(400);
  });

  it('flags a small sample only for a metric a season can make reliable and the player is short of', () => {
    const p = player(1, 'A B', 'ST', {}, { minutes: 500, facts: facts() });
    const ctx = buildPlayerContext(p, ['np_goals', 'clearances', 'tackles', 'xa', 'unknown']);
    // np_goals needs more than a season (luck-heavy, not flagged); clearances needs 545 > 500.
    expect(ctx?.small_sample).toEqual(['clearances', 'tackles']);
  });

  it('calls a metric luck-heavy when it needs more than a season or shows no signal', () => {
    const f = facts();
    expect(isLuckHeavy(f, 'np_goals')).toBe(true);
    expect(isLuckHeavy(f, 'xa')).toBe(true);
    expect(isLuckHeavy(f, 'clearances')).toBe(false);
    expect(isLuckHeavy(f, 'unknown')).toBe(false);
    const p = player(1, 'A B', 'ST', {}, { facts: f });
    expect(luckHeavyMetrics([p], ['np_goals', 'clearances', 'xa'])).toEqual(['np_goals', 'xa']);
  });

  it('is null when the facts could not be read, and missed never goes negative', () => {
    expect(buildPlayerContext(player(1, 'A B', 'ST', {}), [])).toBeNull();
    const odd = buildPlayerContext(player(1, 'A B', 'ST', {}, { facts: facts({ apps: 40 }) }), []);
    expect(odd?.missed).toBe(0);
  });

  it('gives no share when the team figure is missing or zero', () => {
    const ctx = buildPlayerContext(
      player(1, 'A B', 'ST', {}, { facts: facts({ teamNpxg: null, teamNpShots: 0 }) }),
      [],
    );
    expect(ctx?.npxg_share).toBeNull();
    expect(ctx?.shots_share).toBeNull();
  });
});
