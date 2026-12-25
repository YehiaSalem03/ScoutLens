/** Invented moments for the screen's tests: no real match or player. */
import type { MatchMoments, Moment, MomentAction, MomentStep } from '@/lib/api';

export const person = (player_id: number, name: string) => ({ player_id, name });
export const KEEPER = person(1, 'Ada Gloves');
export const RUNNER = person(2, 'Bo Runner');
export const STRIKER = person(3, 'Cy Striker');
export const LOSER = person(4, 'Di Loser');

export function action(idx: number, over: Partial<MomentAction> = {}): MomentAction {
  return {
    idx,
    kind: 'pass',
    x: 20,
    y: 40,
    end_x: 50,
    end_y: 40,
    completed: true,
    cross: false,
    through_ball: false,
    xt: null,
    ...over,
  };
}

export function step(n: number, player = RUNNER, actions = [action(n)]): MomentStep {
  return { n, minute: 23, second: 10 + n, player, actions };
}

export function moment(over: Partial<Moment> = {}): Moment {
  return {
    id: 30,
    period: 1,
    minute: 23,
    second: 6,
    team_id: 901,
    side: 'home',
    goal: true,
    own_goal: false,
    outcome: 'Goal',
    xg: 0.31,
    player: STRIKER,
    score_after: { home: 1, away: 0 },
    origin: 'counter',
    tags: ['goal', 'counter'],
    start: { how: 'interception', lost_by: { player: LOSER, how: 'pass' } },
    seconds: 14,
    passes: 2,
    metres_gained: 95,
    best_pass_step: 1,
    foul: null,
    steps: [
      step(1, KEEPER, [
        action(10, { kind: 'win', x: 10, end_x: null, end_y: null }),
        action(11, { x: 10, end_x: 40, xt: 0.12 }),
      ]),
      step(2, RUNNER, [
        action(12, { kind: 'carry', x: 40, end_x: 76 }),
        action(13, { x: 76, end_x: 100, through_ball: true }),
      ]),
      step(3, STRIKER, [action(30, { kind: 'shot', x: 100, end_x: 120 })]),
    ],
    positions: [
      { x: 118, y: 40, teammate: false, keeper: true, player: person(9, 'Ed Keeper') },
      { x: 104, y: 36, teammate: false, keeper: false, player: person(8, 'Fi Back') },
      { x: 108, y: 50, teammate: true, keeper: false, player: RUNNER },
    ],
    ...over,
  };
}

/** A second moment: a corner that did not score, with no positions recorded. */
export const CHANCE = moment({
  id: 67,
  minute: 45,
  second: 2,
  side: 'away',
  team_id: 902,
  goal: false,
  outcome: 'Saved',
  origin: 'corner',
  tags: ['big_chance', 'set_piece'],
  start: { how: 'corner', lost_by: null },
  passes: 1,
  metres_gained: 0,
  best_pass_step: null,
  steps: [
    step(1, RUNNER, [action(60, { x: 120, y: 80, end_x: 108, cross: true })]),
    step(2, STRIKER, [action(67, { kind: 'shot', x: 108, end_x: 118 })]),
  ],
  positions: null,
});

export const MATCH: MatchMoments = { match_id: 9, moments: [moment(), CHANCE] };
