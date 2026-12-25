/**
 * Turns a move's touches into steps: one step is one player's part, in order.
 *
 * Design position: a carry and the pass after it are one step, because an analyst reads a move as
 * who did what, not as a list of events. A touch with no named player is never merged.
 */
import type { Located, MomentEvent } from './classify';
import type { Action, Person, Step } from './moments.schemas';

export function personOf(playerId: number | null, name: string | null): Person | null {
  return playerId === null ? null : { player_id: playerId, name: name ?? `Player ${playerId}` };
}

/** Touches that win the ball when they open a move; later in it they are just touches. */
const WINNING = new Set([
  'Ball Recovery',
  'Interception',
  'Duel',
  'Goal Keeper',
  '50/50',
  'Clearance',
]);

function kindOf(e: MomentEvent, opens: boolean): Action['kind'] {
  switch (e.type) {
    case 'Pass':
      return 'pass';
    case 'Carry':
      return 'carry';
    case 'Dribble':
      return 'dribble';
    case 'Shot':
      return 'shot';
    case 'Own Goal For':
      return 'own_goal';
    default:
      return opens && WINNING.has(e.type) ? 'win' : 'other';
  }
}

export function actionOf(e: Located, opens: boolean): Action {
  const kind = kindOf(e, opens);
  return {
    idx: e.idx,
    kind,
    x: e.x,
    y: e.y,
    end_x: e.end_x,
    end_y: e.end_y,
    completed: kind === 'pass' || kind === 'dribble' ? e.outcome === 'Complete' : true,
    cross: e.pass_cross === true,
    through_ball: e.pass_technique === 'Through Ball',
    xt: kind === 'pass' || kind === 'carry' ? e.xt_added : null,
  };
}

/** One entry of a move: the touch and who is credited with it. */
export interface Touch {
  event: Located;
  player: Person | null;
  /** Starts a step even when the same player made the touch before it. */
  alone?: boolean;
}

export function stepsOf(touches: readonly Touch[]): Step[] {
  const steps: Step[] = [];
  touches.forEach(({ event, player, alone }, i) => {
    const action = actionOf(event, i === 0);
    const last = steps.at(-1);
    if (!alone && player && last?.player?.player_id === player.player_id) {
      last.actions.push(action);
      return;
    }
    steps.push({
      n: steps.length + 1,
      minute: event.minute,
      second: event.second,
      player,
      actions: [action],
    });
  });
  return steps;
}

/** The step holding the pass that added the most expected threat; null when no pass added any. */
export function bestPassStep(steps: readonly Step[]): number | null {
  let best = 0;
  let found: number | null = null;
  for (const step of steps) {
    for (const a of step.actions) {
      if (a.kind === 'pass' && a.xt !== null && a.xt > best) {
        best = a.xt;
        found = step.n;
      }
    }
  }
  return found;
}
