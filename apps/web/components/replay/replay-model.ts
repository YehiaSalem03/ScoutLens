/**
 * Pure derivations from the frames a replay has received.
 *
 * Design position: the stream sends running state, not a finished match, and the browser keeps
 * every frame it has seen. Each panel is a function of "the frames up to the cursor", so
 * scrubbing back is just slicing the list; nothing is recomputed on the server and no panel keeps
 * its own copy of the match. None of these functions read a clock or the DOM, so each is checked
 * by hand-built frames.
 */
import { TUNABLES } from '@scoutlens/shared';
import type { MatchDetail, ReplayFrame, SubImpact } from '@/lib/api';
import { displayName } from '@/lib/format';
import type { NetworkPass } from '@/components/pitch/PassNetwork';
import type { TimelineSeries } from '@/components/pitch/XgTimeline';

export type Side = 'home' | 'away';

/** Match clock as shown on a scoreboard: minutes can pass 90 in stoppage time. */
export function formatClock(minute: number, second: number): string {
  return `${minute}:${String(second).padStart(2, '0')}`;
}

/**
 * Minutes played as m:ss ("77:55"). The match data holds fractional minutes, and a float on a
 * stats table reads as noise; the seconds are rounded, never truncated, so 59.99 is "60:00".
 */
export function formatMinutes(minutes: number): string {
  const total = Math.round(Math.max(0, minutes) * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Shot rows in the shape ShotMap reads (the same columns the profile pitch endpoint returns). */
export function shotRows(frames: readonly ReplayFrame[]): Record<string, unknown>[] {
  return frames
    .filter(
      (f) => f.event.type === 'Shot' && f.period <= 4 && f.event.x !== null && f.event.y !== null,
    )
    .map((f) => ({
      event_id: `replay-${f.idx}`,
      minute: f.minute,
      x: f.event.x,
      y: f.event.y,
      xg: f.event.xg,
      outcome: f.event.outcome ?? 'Unknown',
      is_goal: f.event.outcome === 'Goal',
      is_penalty: false,
      body_part: null,
    }));
}

/**
 * One cumulative-xG series per side. A shot the model did not score is left out of the line
 * (counting it as 0 xG would claim a measurement), which is why the caller checks `xgAvailable`.
 */
export function xgSeries(
  frames: readonly ReplayFrame[],
  names: Record<Side, string>,
): TimelineSeries[] {
  const out: Record<Side, { minute: number; xg: number; isGoal: boolean }[]> = {
    home: [],
    away: [],
  };
  for (const f of frames) {
    if (f.event.type !== 'Shot' || f.period > 4 || f.event.xg === null) continue;
    out[f.event.side].push({
      minute: f.minute,
      xg: f.event.xg,
      isGoal: f.event.outcome === 'Goal',
    });
  }
  return [
    { name: names.home, shots: out.home },
    { name: names.away, shots: out.away },
  ];
}

export function xgAvailable(frames: readonly ReplayFrame[]): boolean {
  return frames.some((f) => f.xg !== null);
}

export interface MomentumPoint {
  minute: number;
  home: number;
  away: number;
}

/**
 * Momentum as one point per match minute (the last frame of that minute), so a 3,000-event match
 * draws a 90-point line, not a 3,000-point one. Empty when the xT grid was not applied.
 */
export function momentumSeries(frames: readonly ReplayFrame[]): MomentumPoint[] {
  const byMinute = new Map<number, MomentumPoint>();
  for (const f of frames) {
    if (f.momentum === null || f.period > 4) continue;
    byMinute.set(f.minute, { minute: f.minute, home: f.momentum.home, away: f.momentum.away });
  }
  return [...byMinute.values()].sort((a, b) => a.minute - b.minute);
}

export interface MomentumGoal {
  minute: number;
  side: Side;
  /** The scorer; null for an own goal (the data names the beneficiary side, not the player) or when unnamed. */
  name: string | null;
  ownGoal: boolean;
}

/**
 * Every goal so far, for the momentum chart: a shot with outcome Goal, or an own goal, on the side
 * the goal counts for. Shoot-out kicks (period 5) are not goals of the match and are left out.
 */
export function momentumGoals(frames: readonly ReplayFrame[]): MomentumGoal[] {
  return frames.flatMap((f): MomentumGoal[] => {
    if (f.period > 4) return [];
    if (f.event.type === 'Shot' && f.event.outcome === 'Goal')
      return [{ minute: f.minute, side: f.event.side, name: f.event.player_name, ownGoal: false }];
    if (f.event.type === 'Own Goal For')
      return [{ minute: f.minute, side: f.event.side, name: null, ownGoal: true }];
    return [];
  });
}

/** Newest-first slice of events for the feed. */
export function recentFrames(
  frames: readonly ReplayFrame[],
  size: number = TUNABLES.replay.eventFeedSize.value,
): ReplayFrame[] {
  return frames.slice(-size).reverse();
}

/** The substitution list as of the cursor: the newest frame that carried one (null means unchanged). */
export function latestSubImpact(frames: readonly ReplayFrame[]): SubImpact[] {
  for (let i = frames.length - 1; i >= 0; i--) {
    const subs = frames[i]?.sub_impact;
    if (subs) return subs;
  }
  return [];
}

const COMPLETE = new Set([null, 'Complete']);

/**
 * Completed passes of one side with their receiver.
 *
 * The frame has no receiver field, so the receiver is the player of the very next event if it is
 * the same team and a different player (in StatsBomb the receipt event follows the pass). A frame
 * gap (the next idx is missing) or an event by the other team leaves the receiver unknown rather
 * than guessed, and PassNetwork then draws no link for that pass.
 */
export function passesOf(frames: readonly ReplayFrame[], side: Side): NetworkPass[] {
  const out: NetworkPass[] = [];
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (!f || f.event.type !== 'Pass' || f.event.side !== side || f.event.player_id === null)
      continue;
    if (!COMPLETE.has(f.event.outcome) || f.event.x === null || f.event.y === null) continue;
    const next = frames[i + 1];
    const recipient =
      next &&
      next.idx === f.idx + 1 &&
      next.event.team_id === f.event.team_id &&
      next.event.player_id !== null &&
      next.event.player_id !== f.event.player_id
        ? next.event.player_id
        : null;
    out.push({
      passerId: f.event.player_id,
      recipientId: recipient,
      x: f.event.x,
      y: f.event.y,
      endX: f.event.end_x,
      endY: f.event.end_y,
    });
  }
  return out;
}

/** Player id to name, from both lineups plus anyone who only appears as a substitution. */
export function nameIndex(match: MatchDetail): Map<number, string> {
  const names = new Map<number, string>();
  for (const p of [...match.lineups.home, ...match.lineups.away])
    names.set(p.player_id, displayName(p));
  for (const s of match.substitutions) {
    if (s.player_off.name)
      names.set(
        s.player_off.player_id,
        displayName({ name: s.player_off.name, nickname: s.player_off.nickname }),
      );
    if (s.player_on.name)
      names.set(
        s.player_on.player_id,
        displayName({ name: s.player_on.name, nickname: s.player_on.nickname }),
      );
  }
  return names;
}
