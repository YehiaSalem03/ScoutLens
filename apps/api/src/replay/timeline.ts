/**
 * Replay timeline: turns one match's events into frames carrying running state.
 *
 * Design position: a pure function over rows, no clock and no database, so every figure on a
 * frame is hand-checkable. Two rules shape it.
 *  1. A frame never contains the future. A live replay that showed a substitution's "after"
 *     numbers at the moment of the change would be a spoiler, so each frame computes sub-impact
 *     from the play seen so far, and the windows grow until both sides are as long as the
 *     smaller of "time before the change" and "time after it".
 *  2. The windows are equal-length (PLAN.md section 8 row 4.8): comparing 60 minutes before with
 *     20 after would credit or blame the substitute for the game state, not for the change.
 * Penalty shoot-out events (period 5) are emitted but never counted in score, xG or momentum.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { ReplayFrame, SubImpact } from './replay.schemas';

const T = TUNABLES.replay;

/** Last period whose play counts (4 = second half of extra time); 5 is the shoot-out. */
const LAST_PLAYED_PERIOD = 4;
const MS_PER_MINUTE = 60_000;
const MS_PER_90 = 90 * MS_PER_MINUTE;

export interface TimelineEvent {
  idx: number;
  period: number;
  minute: number;
  second: number;
  t_ms: number;
  team_id: number;
  player_id: number | null;
  recipient_id: number | null;
  player_name: string | null;
  type: string;
  outcome: string | null;
  /** Home-frame coordinates (events_home_frame). */
  x: number | null;
  y: number | null;
  end_x: number | null;
  end_y: number | null;
  xt_added: number | null;
  /** Joined from `shots`; null for non-shots and for shots the model was not applied to. */
  xg: number | null;
}

export interface TimelineSub {
  team_id: number;
  t_ms: number;
  minute: number;
  player_off: number;
  player_on: number;
}

export interface TimelineInput {
  homeTeamId: number;
  awayTeamId: number;
  /** Ordered by idx. */
  events: readonly TimelineEvent[];
  subs: readonly TimelineSub[];
  focusPlayerId?: number | null;
  /** First event index to emit; earlier events still build the running state. */
  from?: number;
}

type Side = 'home' | 'away';

/** Running sums indexed by time: `sumTo(t)` is the total of every value at or before `t`. */
class Series {
  private readonly ts: number[] = [];
  private readonly cum: number[] = [0];

  add(t: number, value: number): void {
    this.ts.push(t);
    this.cum.push((this.cum[this.cum.length - 1] ?? 0) + value);
  }

  sumTo(t: number): number {
    let lo = 0;
    let hi = this.ts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((this.ts[mid] ?? Infinity) <= t) lo = mid + 1;
      else hi = mid;
    }
    return this.cum[lo] ?? 0;
  }

  /** Sum over the half-open window (from, to]. */
  between(from: number, to: number): number {
    return this.sumTo(to) - this.sumTo(from);
  }
}

const round = (v: number, dp: number): number => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};
const round3 = (v: number): number => round(v, 3);
const round4 = (v: number): number => round(v, 4);

/** True when every counted shot carries an xG value (an empty match counts as available). */
function xgAvailable(events: readonly TimelineEvent[]): boolean {
  return events.every((e) => e.period > LAST_PLAYED_PERIOD || e.type !== 'Shot' || e.xg !== null);
}

export function buildFrames(input: TimelineInput): ReplayFrame[] {
  const { homeTeamId, events, subs } = input;
  const from = input.from ?? 0;
  const focusId = input.focusPlayerId ?? null;
  const played = events.filter((e) => e.period <= LAST_PLAYED_PERIOD);
  const hasXg = xgAvailable(events);
  const hasXt = played.some((e) => e.xt_added !== null);
  const playEnd = played.length ? Math.max(...played.map((e) => e.t_ms)) : 0;

  const sideOf = (teamId: number): Side => (teamId === homeTeamId ? 'home' : 'away');
  const xgSeries: Record<Side, Series> = { home: new Series(), away: new Series() };
  const xtSeries: Record<Side, Series> = { home: new Series(), away: new Series() };
  for (const e of played) {
    const s = sideOf(e.team_id);
    if (e.xg !== null) xgSeries[s].add(e.t_ms, e.xg);
    if (e.xt_added !== null) xtSeries[s].add(e.t_ms, e.xt_added);
  }

  const orderedSubs = [...subs].sort((a, b) => a.t_ms - b.t_ms);

  const per90 = (side: Side, a: number, b: number, len: number) => {
    const other: Side = side === 'home' ? 'away' : 'home';
    const scale = MS_PER_90 / len;
    return {
      xg_for: hasXg ? round3(xgSeries[side].between(a, b) * scale) : null,
      xg_against: hasXg ? round3(xgSeries[other].between(a, b) * scale) : null,
      xt_for: hasXt ? round3(xtSeries[side].between(a, b) * scale) : null,
    };
  };

  /** Impact of every substitution made by `now`, from the play seen up to `now` only. */
  const subImpactAt = (now: number): SubImpact[] =>
    orderedSubs
      .filter((s) => s.t_ms <= now)
      .map((s): SubImpact => {
        const side = sideOf(s.team_id);
        const beforeMs = s.t_ms;
        const afterMs = now - s.t_ms;
        const len = Math.min(beforeMs, afterMs);
        const base = {
          team_id: s.team_id,
          side,
          player_off: s.player_off,
          player_on: s.player_on,
          minute: s.minute,
          t_ms: s.t_ms,
        };
        if (len < T.subImpactMinWindowMs.value) {
          const need = T.subImpactMinWindowMs.value / MS_PER_MINUTE;
          return {
            ...base,
            available: false,
            reason: `n/a: needs at least ${need} minutes of play either side of the change (${round(beforeMs / MS_PER_MINUTE, 1)} before, ${round(afterMs / MS_PER_MINUTE, 1)} after so far).`,
            window_minutes: null,
            before: null,
            after: null,
            delta: null,
          };
        }
        const before = per90(side, s.t_ms - len, s.t_ms, len);
        const after = per90(side, s.t_ms, s.t_ms + len, len);
        const diff = (a: number | null, b: number | null): number | null =>
          a === null || b === null ? null : round3(a - b);
        return {
          ...base,
          available: true,
          reason: null,
          window_minutes: round(len / MS_PER_MINUTE, 1),
          before,
          after,
          delta: {
            xg_for: diff(after.xg_for, before.xg_for),
            xg_against: diff(after.xg_against, before.xg_against),
            xt_for: diff(after.xt_for, before.xt_for),
          },
        };
      });

  const score = { home: 0, away: 0 };
  const xgTotal = { home: 0, away: 0 };
  const focus = { events: 0, shots: 0, goals: 0, xg: 0, xt: 0 };
  let emittedFirst = false;
  let prevSubCount = 0;
  let prevRefreshBucket = -1;
  const frames: ReplayFrame[] = [];
  const lastIdx = events.length ? (events[events.length - 1]?.idx ?? -1) : -1;

  for (const e of events) {
    const side = sideOf(e.team_id);
    const counts = e.period <= LAST_PLAYED_PERIOD;
    const isGoal =
      counts && ((e.type === 'Shot' && e.outcome === 'Goal') || e.type === 'Own Goal For');
    if (isGoal) score[side]++;
    if (counts && e.xg !== null) xgTotal[side] += e.xg;

    const byFocus = focusId !== null && e.player_id === focusId;
    if (counts && byFocus) {
      focus.events++;
      if (e.type === 'Shot') {
        focus.shots++;
        if (e.outcome === 'Goal') focus.goals++;
        focus.xg += e.xg ?? 0;
      }
      focus.xt += e.xt_added ?? 0;
    }

    // Past the end of play (shoot-out) the clock stays where regulation left it.
    const now = Math.min(e.t_ms, playEnd);
    const activeSubs = orderedSubs.filter((s) => s.t_ms <= now).length;
    const bucket = Math.floor(now / T.subImpactRefreshMs.value);
    const refresh =
      !emittedFirst ||
      activeSubs !== prevSubCount ||
      (activeSubs > 0 && bucket !== prevRefreshBucket) ||
      e.idx === lastIdx;
    prevSubCount = activeSubs;
    prevRefreshBucket = bucket;

    if (e.idx < from) continue;
    emittedFirst = true;

    const window = T.momentumWindowMs.value;
    const frame: ReplayFrame = {
      idx: e.idx,
      period: e.period,
      minute: e.minute,
      second: e.second,
      t_ms: e.t_ms,
      event: {
        type: e.type,
        outcome: e.outcome,
        team_id: e.team_id,
        side,
        player_id: e.player_id,
        player_name: e.player_name,
        x: e.x,
        y: e.y,
        end_x: e.end_x,
        end_y: e.end_y,
        xg: e.xg === null ? null : round3(e.xg),
        xt_added: e.xt_added === null ? null : round4(e.xt_added),
      },
      score: { home: score.home, away: score.away },
      xg: hasXg ? { home: round3(xgTotal.home), away: round3(xgTotal.away) } : null,
      momentum: hasXt
        ? {
            home: round4(xtSeries.home.between(now - window, now)),
            away: round4(xtSeries.away.between(now - window, now)),
          }
        : null,
      sub_impact: refresh ? subImpactAt(now) : null,
      focus:
        focusId === null
          ? null
          : {
              player_id: focusId,
              involved: byFocus || e.recipient_id === focusId,
              totals: {
                events: focus.events,
                shots: focus.shots,
                goals: focus.goals,
                xg: hasXg ? round3(focus.xg) : null,
                xt_added: hasXt ? round4(focus.xt) : null,
              },
            },
      final: e.idx === lastIdx,
    };
    frames.push(frame);
  }
  return frames;
}
