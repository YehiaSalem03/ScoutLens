/**
 * The rules of a moment: what counts as a touch, where a move starts, who lost the ball and what
 * the move is called.
 *
 * Design position: every rule is a pure function of event rows, so each can be tested on a few
 * hand-built events and read beside docs/METRICS.md. Coordinates stay in each team's own frame
 * (attacking x = 120). A rule names a cause only when the data shows it; otherwise it says nothing.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { Moment } from './moments.schemas';

/** One event of a match, with its shot and set-piece columns (null on other events). */
export interface MomentEvent {
  idx: number;
  period: number;
  minute: number;
  second: number;
  t_ms: number;
  team_id: number;
  player_id: number | null;
  player_name: string | null;
  possession: number;
  play_pattern: string | null;
  type: string;
  outcome: string | null;
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
  pass_type: string | null;
  pass_cross: boolean | null;
  pass_technique: string | null;
  duel_type: string | null;
  gk_type: string | null;
  xt_added: number | null;
  shot_type: string | null;
  is_penalty: boolean | null;
  is_goal: boolean | null;
  xg: number | null;
  origin: string | null;
}

export type Located = MomentEvent & { x: number; y: number };
export type StartHow = Moment['start']['how'];
export type LostHow = NonNullable<Moment['start']['lost_by']>['how'];

const ON_BALL = new Set([
  'Pass',
  'Carry',
  'Dribble',
  'Shot',
  'Ball Recovery',
  'Interception',
  'Duel',
  'Goal Keeper',
  'Clearance',
  '50/50',
  'Miscontrol',
  'Dispossessed',
  'Foul Won',
  'Own Goal For',
]);
/** Goalkeeper events that describe a shot the keeper never touched. */
const KEEPER_NO_TOUCH = new Set(['Shot Faced', 'Goal Conceded', 'Penalty Conceded']);

export function isOnBall(e: MomentEvent): e is Located {
  if (!ON_BALL.has(e.type) || e.x === null || e.y === null) return false;
  if (e.type === 'Duel') return e.duel_type !== 'Aerial Lost';
  if (e.type === 'Goal Keeper') return e.gk_type === null || !KEEPER_NO_TOUCH.has(e.gk_type);
  return true;
}

const RESTART_PASSES: Record<string, StartHow> = {
  Corner: 'corner',
  'Free Kick': 'free_kick',
  'Throw-in': 'throw_in',
  'Goal Kick': 'goal_kick',
  'Kick Off': 'kick_off',
};

/** How a dead ball was taken, or null for an event in open play. */
function restartOf(e: MomentEvent): StartHow | null {
  if (e.type === 'Pass') return RESTART_PASSES[e.pass_type ?? ''] ?? null;
  if (e.type !== 'Shot') return null;
  if (e.is_penalty) return 'penalty';
  if (e.shot_type === 'Free Kick') return 'free_kick';
  return e.shot_type === 'Corner' ? 'corner' : null;
}

/** The team's last restart of the move, else its first touch. `attack` is never empty. */
export function startOf(attack: readonly Located[]): Located {
  return attack.findLast((e) => restartOf(e) !== null) ?? attack[0]!;
}

export function startHow(start: MomentEvent): StartHow {
  const restart = restartOf(start);
  if (restart) return restart;
  if (start.pass_type === 'Recovery') return 'recovery';
  if (start.pass_type === 'Interception') return 'interception';
  switch (start.type) {
    case 'Interception':
      return 'interception';
    case 'Duel':
      return 'tackle';
    case 'Goal Keeper':
      return 'keeper';
    case 'Ball Recovery':
    case '50/50':
    case 'Clearance':
      return 'recovery';
    default:
      return 'other';
  }
}

/** Only a ball won in open play has a loser. */
const WON_HOWS = new Set<StartHow>(['interception', 'tackle', 'recovery', 'keeper', 'other']);

function lostHow(e: MomentEvent): LostHow | null {
  switch (e.type) {
    case 'Pass':
      // An "Injury Clearance" gives the ball away on purpose: nobody lost it.
      if (e.outcome === 'Complete' || e.outcome === 'Injury Clearance') return null;
      return e.pass_type === 'Corner' ? 'corner' : 'pass';
    case 'Miscontrol':
      return 'miscontrol';
    case 'Dispossessed':
      return 'dispossessed';
    case 'Dribble':
      return e.outcome === 'Incomplete' ? 'dribble' : null;
    case 'Shot':
      return 'shot';
    default:
      return null;
  }
}

/** The opponent's last touch before the move, when it shows how the ball was lost. */
export function lostBy(
  events: readonly MomentEvent[],
  start: MomentEvent,
): { event: MomentEvent; how: LostHow } | null {
  if (!WON_HOWS.has(startHow(start))) return null;
  const from = start.idx - TUNABLES.replay.moments.lostByLookback.value;
  const last = events.findLast(
    (e) =>
      e.team_id !== start.team_id &&
      e.period === start.period &&
      e.idx < start.idx &&
      e.idx >= from &&
      isOnBall(e),
  );
  if (!last) return null;
  const how = lostHow(last);
  return how ? { event: last, how } : null;
}

const HIGH_WIN_MIN_X =
  120 - TUNABLES.team.highTurnoverMetres.value * TUNABLES.progressive.yardsPerMetre.value;

/** The move's label: the first rule that fits (docs/METRICS.md). */
export function originOf(
  end: MomentEvent,
  start: Located,
  completedPasses: number,
): Moment['origin'] {
  const rules = TUNABLES.replay.moments;
  if (end.origin !== null && end.origin !== 'open_play') return end.origin as Moment['origin'];
  if (end.is_penalty) return 'penalty';
  const seconds = (end.t_ms - start.t_ms) / 1000;
  const restart = restartOf(start);
  // shot_origin covers shots only, so an own goal's set piece is worked out here.
  if (
    end.type === 'Own Goal For' &&
    seconds <= TUNABLES.team.setPieceWindowSeconds.value &&
    (restart === 'corner' ||
      (restart === 'free_kick' && start.x >= TUNABLES.team.setPieceFreeKickMinX.value))
  ) {
    return restart;
  }
  if (restart === null) {
    if (
      end.play_pattern === 'From Counter' ||
      (start.x < rules.counterMaxStartX.value && seconds <= rules.counterMaxSeconds.value)
    ) {
      return 'counter';
    }
    if (start.x >= HIGH_WIN_MIN_X && seconds <= rules.highWinMaxSeconds.value) return 'high_win';
  }
  return completedPasses >= rules.buildUpMinPasses.value ? 'build_up' : 'open_play';
}

const SET_PIECES = new Set<Moment['origin']>([
  'penalty',
  'direct_free_kick',
  'corner',
  'free_kick',
  'long_throw',
]);

export const isBigChance = (xg: number | null): boolean =>
  xg !== null && xg >= TUNABLES.match.bigChanceXg.value;

export function tagsOf(goal: boolean, xg: number | null, origin: Moment['origin']): Moment['tags'] {
  const tags: Moment['tags'] = [];
  if (goal) tags.push('goal');
  if (isBigChance(xg)) tags.push('big_chance');
  if (origin === 'counter' || origin === 'high_win') tags.push(origin);
  if (SET_PIECES.has(origin)) tags.push('set_piece');
  return tags;
}
