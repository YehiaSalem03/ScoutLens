/**
 * Builds the key moments of one match from its events.
 *
 * Design position: a moment is one attack by one team, up to its goal or its best shot, so a
 * flurry of rebounds is one moment. It says what happened in order and never that one action
 * caused the goal. Pure, so the whole rule set runs in tests without a database.
 */
import { TUNABLES } from '@scoutlens/shared';
import {
  isBigChance,
  isOnBall,
  lostBy,
  originOf,
  startHow,
  startOf,
  tagsOf,
  type Located,
  type MomentEvent,
} from './classify';
import type { Moment, Position } from './moments.schemas';
import { bestPassStep, personOf, stepsOf, type Touch } from './steps';

/** One player in a shot's freeze frame; `idx` is the shot's event. */
export interface PositionRow {
  idx: number;
  player_id: number | null;
  player_name: string | null;
  x: number;
  y: number;
  is_teammate: boolean;
  is_keeper: boolean;
}

export interface MomentsInput {
  homeTeamId: number;
  /** In idx order. */
  events: readonly MomentEvent[];
  positions: readonly PositionRow[];
}

/** Periods 1 to 4: the penalty shoot-out is not an attack. */
const LAST_PLAYED_PERIOD = 4;

const isGoal = (e: MomentEvent): boolean => e.type === 'Own Goal For' || e.is_goal === true;

/** One endpoint per possession and team: its goal, else its highest xG, the earliest on a tie. */
function endpoints(events: readonly MomentEvent[]): Located[] {
  const best = new Map<string, Located>();
  for (const e of events) {
    if ((e.type !== 'Shot' && e.type !== 'Own Goal For') || !isOnBall(e)) continue;
    const key = `${e.possession}|${e.team_id}`;
    const held = best.get(key);
    if (!held || (!isGoal(held) && (isGoal(e) || (e.xg ?? 0) > (held.xg ?? 0)))) best.set(key, e);
  }
  return [...best.values()].sort((a, b) => a.idx - b.idx);
}

/** The team's touches of one possession, up to and including `lastIdx`. */
function attackOf(
  events: readonly MomentEvent[],
  teamId: number,
  possession: number,
  lastIdx: number,
): Located[] {
  return events.filter(
    (e): e is Located =>
      e.team_id === teamId && e.possession === possession && e.idx <= lastIdx && isOnBall(e),
  );
}

/** The foul behind a penalty kick, and the move it ended. */
function penaltyCause(events: readonly MomentEvent[], kick: Located) {
  const from = kick.idx - TUNABLES.replay.moments.penaltyCauseLookback.value;
  const foul = events.findLast(
    (e) =>
      e.type === 'Foul Committed' &&
      e.team_id !== kick.team_id &&
      e.period === kick.period &&
      e.idx < kick.idx &&
      e.idx >= from,
  );
  if (!foul) return { foul: null, won: null, attack: [] };
  // The source writes the two sides of one foul next to each other; a handball has no winner.
  const won =
    events.find(
      (e) =>
        e.type === 'Foul Won' && e.team_id === kick.team_id && Math.abs(e.idx - foul.idx) === 1,
    ) ?? null;
  const attack = attackOf(
    events,
    kick.team_id,
    foul.possession,
    Math.max(foul.idx, won?.idx ?? foul.idx),
  );
  return { foul, won, attack };
}

/** An own goal is credited to the opponent named on the paired "Own Goal Against" event. */
function ownGoalScorer(events: readonly MomentEvent[], end: MomentEvent) {
  let against: MomentEvent | undefined;
  for (const e of events) {
    if (e.type !== 'Own Goal Against' || e.team_id === end.team_id || e.period !== end.period)
      continue;
    if (!against || Math.abs(e.idx - end.idx) < Math.abs(against.idx - end.idx)) against = e;
  }
  return against ? personOf(against.player_id, against.player_name) : null;
}

const touchOf = (event: Located): Touch => ({
  event,
  player: personOf(event.player_id, event.player_name),
});

function positionsAt(rows: readonly PositionRow[], idx: number): Position[] | null {
  const frame = rows.filter((r) => r.idx === idx);
  if (frame.length === 0) return null;
  return frame.map((r) => ({
    x: r.x,
    y: r.y,
    teammate: r.is_teammate,
    keeper: r.is_keeper,
    player: personOf(r.player_id, r.player_name),
  }));
}

export function buildMoments(input: MomentsInput): Moment[] {
  const events = input.events.filter((e) => e.period <= LAST_PLAYED_PERIOD);
  const goals = events.filter(isGoal);
  const moments: Moment[] = [];

  for (const end of endpoints(events)) {
    const goal = isGoal(end);
    const ownGoal = end.type === 'Own Goal For';
    const penalty = end.is_penalty === true || end.origin === 'penalty';
    const cause = penalty ? penaltyCause(events, end) : null;

    // For a penalty the move is the one before the foul, and the kick follows it.
    let attack = cause ? cause.attack : attackOf(events, end.team_id, end.possession, end.idx);
    if (attack.length === 0) attack = [end];
    const start = startOf(attack);
    const move = attack.slice(attack.indexOf(start));
    const last = move.at(-1)!;

    const scorer = ownGoal ? ownGoalScorer(events, end) : null;
    const touches = move.map(touchOf);
    if (ownGoal) touches[touches.length - 1] = { event: end, player: scorer, alone: true };
    if (cause && !move.includes(end)) touches.push({ ...touchOf(end), alone: true });
    const steps = stepsOf(touches);

    const passes = move.filter((e) => e.type === 'Pass' && e.outcome === 'Complete').length;
    const origin = originOf(end, start, passes);
    const xg = ownGoal ? null : end.xg;
    if (!goal && !isBigChance(xg) && origin !== 'counter' && origin !== 'high_win') continue;

    const lost = lostBy(events, start);
    const scored = goals.filter((g) => g.idx <= end.idx);
    const home = scored.filter((g) => g.team_id === input.homeTeamId).length;

    moments.push({
      id: end.idx,
      period: end.period,
      minute: end.minute,
      second: end.second,
      team_id: end.team_id,
      side: end.team_id === input.homeTeamId ? 'home' : 'away',
      goal,
      own_goal: ownGoal,
      outcome: ownGoal ? null : end.outcome,
      xg,
      player: ownGoal ? scorer : personOf(end.player_id, end.player_name),
      score_after: { home, away: scored.length - home },
      origin,
      tags: tagsOf(goal, xg, origin),
      start: {
        how: startHow(start),
        lost_by: lost
          ? { player: personOf(lost.event.player_id, lost.event.player_name), how: lost.how }
          : null,
      },
      seconds: Math.round((last.t_ms - start.t_ms) / 100) / 10,
      passes,
      metres_gained: Math.round((last.x - start.x) / TUNABLES.progressive.yardsPerMetre.value),
      best_pass_step: bestPassStep(steps),
      foul: cause?.foul
        ? {
            by: personOf(cause.foul.player_id, cause.foul.player_name),
            on: cause.won ? personOf(cause.won.player_id, cause.won.player_name) : null,
            minute: cause.foul.minute,
            second: cause.foul.second,
          }
        : null,
      steps,
      positions: ownGoal ? null : positionsAt(input.positions, end.idx),
    });
  }
  return moments;
}
