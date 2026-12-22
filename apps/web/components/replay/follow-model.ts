/**
 * Followed-player and player-table figures, counted in the browser from the frames received.
 *
 * Design position: the stream sends one event per frame and the browser keeps them all, so a
 * player's running totals are a pure function of "the frames up to the cursor". That makes them
 * right when the replay is paused, scrubbed or at full time, and when the followed set changes:
 * nothing is asked of the server and nothing is lost by reconnecting. The rating mirrors the
 * API's `matchRating()` (apps/api/src/matches/rating.ts) with the same tunables; it leaves out
 * cards, which the frames do not carry, and full time swaps in the API's final figures.
 */
import { TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import type { MatchDetail, MatchPlayerStats, ReplayFrame } from '@/lib/api';
import { displayName } from '@/lib/format';
import type { Side } from './replay-model';

const R = TUNABLES.match.rating;
const MAX_FOLLOWED = TUNABLES.match.maxFollowedPlayers.value;

/** Same action list as the season "touches" metric. */
const TOUCH_TYPES = new Set([
  'Pass',
  'Shot',
  'Dribble',
  'Miscontrol',
  'Dispossessed',
  'Clearance',
  'Interception',
  'Ball Recovery',
  'Block',
  'Goal Keeper',
]);
const WON = new Set(['Won', 'Success In Play', 'Success Out']);
const COMPLETE = new Set([null, 'Complete']);
const FALLBACK_GROUP: PositionGroupId = 'DM_CM';

export interface RatingPart {
  label: string;
  value: number;
}

/** One player's counts so far; the same fields for the table, the follow cards and the rating. */
export interface PlayerTotals {
  events: number;
  touches: number;
  passes: number;
  passesCompleted: number;
  shots: number;
  goals: number;
  assists: number;
  /** Null until a shot carries an xG, so "no model" reads as n/a, not 0. */
  xg: number | null;
  xa: number | null;
  xt: number | null;
  tacklesInterceptions: number;
  turnovers: number;
  aerialsWon: number;
  aerialsLost: number;
  /** Pressure events made right after losing the ball, as the season metric counts them. */
  counterpressures: number;
}

const empty = (): PlayerTotals => ({
  events: 0,
  touches: 0,
  passes: 0,
  passesCompleted: 0,
  shots: 0,
  goals: 0,
  assists: 0,
  xg: null,
  xa: null,
  xt: null,
  tacklesInterceptions: 0,
  turnovers: 0,
  aerialsWon: 0,
  aerialsLost: 0,
  counterpressures: 0,
});

/**
 * Running totals for every player in the frames, one pass over the list. Penalty shoot-out
 * events (period 5) are left out, as the full-time stats leave them out.
 */
export function totalsByPlayer(frames: readonly ReplayFrame[]): Map<number, PlayerTotals> {
  const out = new Map<number, PlayerTotals>();
  const of = (id: number): PlayerTotals => {
    let t = out.get(id);
    if (!t) {
      t = empty();
      out.set(id, t);
    }
    return t;
  };
  for (const f of frames) {
    if (f.period > 4) continue;
    const e = f.event;
    if (e.type === 'Shot' && e.key_pass_player_id !== null) {
      // Credit the passer: xA is the shot's xG, an assist is a shot that scored.
      const passer = of(e.key_pass_player_id);
      if (e.xg !== null) passer.xa = (passer.xa ?? 0) + e.xg;
      if (e.outcome === 'Goal') passer.assists += 1;
    }
    if (e.player_id === null) continue;
    const t = of(e.player_id);
    t.events += 1;
    if (TOUCH_TYPES.has(e.type) && e.x !== null) t.touches += 1;
    if (e.type === 'Pass') {
      t.passes += 1;
      if (COMPLETE.has(e.outcome)) t.passesCompleted += 1;
    }
    if (e.type === 'Shot') {
      t.shots += 1;
      if (e.outcome === 'Goal') t.goals += 1;
      if (e.xg !== null) t.xg = (t.xg ?? 0) + e.xg;
    }
    if (e.xt_added !== null) t.xt = (t.xt ?? 0) + e.xt_added;
    if ((e.type === 'Duel' || e.type === 'Interception') && e.outcome && WON.has(e.outcome))
      t.tacklesInterceptions += 1;
    if (e.type === 'Dispossessed' || e.type === 'Miscontrol') t.turnovers += 1;
    if (e.aerial_won) t.aerialsWon += 1;
    if (e.aerial_lost) t.aerialsLost += 1;
    if (e.counterpress && e.type === 'Pressure') t.counterpressures += 1;
  }
  return out;
}

const hundredths = (v: number): number => Math.round(v * 100);

/** The API's rating arithmetic, in hundredths so the parts add up to the rating exactly. */
export function liveRating(
  t: PlayerTotals,
  group: PositionGroupId | null,
  minutes: number,
): { rating: number | null; parts: RatingPart[] } {
  if (minutes < R.minMinutes.value) return { rating: null, parts: [] };
  const w = R.weights.value[group ?? FALLBACK_GROUP];
  const parts = [
    { label: 'Starting point', cents: hundredths(R.base.value) },
    { label: 'Goals', cents: hundredths(t.goals * w.goal) },
    { label: 'Chance quality (xG)', cents: hundredths((t.xg ?? 0) * w.xg) },
    { label: 'Assists', cents: hundredths(t.assists * w.assist) },
    { label: 'Chances created (xA)', cents: hundredths((t.xa ?? 0) * w.xa) },
    { label: 'Moving the ball forward (xT)', cents: hundredths((t.xt ?? 0) * w.xt) },
    {
      label: 'Tackles and interceptions',
      cents: hundredths(t.tacklesInterceptions * w.defensive),
    },
    { label: 'Turnovers', cents: hundredths(t.turnovers * w.turnover) },
  ];
  const raw = parts.reduce((s, p) => s + p.cents, 0);
  const clamped = Math.min(hundredths(R.max.value), Math.max(hundredths(R.min.value), raw));
  const out = parts
    .filter((p, i) => i === 0 || p.cents !== 0)
    .map((p) => ({ label: p.label, value: p.cents / 100 }));
  if (clamped !== raw)
    out.push({ label: 'Kept within the 3 to 10 range', value: (clamped - raw) / 100 });
  return { rating: clamped / 100, parts: out };
}

/**
 * Minutes a player has been on the pitch by the match clock: from kick-off for a starter, from the
 * substitution minute for a substitute, to the clock or the minute he went off. A substitute who
 * has not come on has none, so he gets no rating yet.
 */
export function minutesOnPitch(match: MatchDetail, playerId: number, clockMinute: number): number {
  const lineup = [...match.lineups.home, ...match.lineups.away].find(
    (p) => p.player_id === playerId,
  );
  const cameOn = match.substitutions.find((s) => s.player_on.player_id === playerId);
  const wentOff = match.substitutions.find((s) => s.player_off.player_id === playerId);
  const from = lineup?.started ? 0 : (cameOn?.minute ?? null);
  if (from === null) return 0;
  return Math.max(0, Math.min(clockMinute, wentOff?.minute ?? Infinity) - from);
}

/** One row of the player table or one follow card: live from frames, or final from the API. */
export interface PlayerRow {
  playerId: number;
  /** The known name (nickname when there is one). */
  name: string;
  side: Side;
  teamName: string;
  position: PositionGroupId | null;
  minutes: number;
  goals: number;
  assists: number;
  shots: number;
  xg: number | null;
  xa: number | null;
  passes: number;
  passPct: number | null;
  touches: number;
  tacklesInterceptions: number;
  aerialsWon: number;
  aerialsLost: number;
  counterpressures: number;
  xt: number | null;
  events: number | null;
  yellow: number | null;
  red: number | null;
  rating: number | null;
  ratingParts: readonly RatingPart[];
  /** True once the row is the API's full-time figure rather than a running count. */
  final: boolean;
}

/** Every player of both line-ups with the figures counted from the frames up to the clock. */
export function liveRows(
  match: MatchDetail,
  frames: readonly ReplayFrame[],
  clockMinute: number,
): PlayerRow[] {
  const totals = totalsByPlayer(frames);
  // With the xG model applied a player who has not shot or created a chance has 0, not "n/a".
  const modelOn = frames.some((f) => f.xg !== null);
  const rows: PlayerRow[] = [];
  for (const side of ['home', 'away'] as const) {
    for (const p of match.lineups[side]) {
      const t = totals.get(p.player_id) ?? empty();
      const minutes = minutesOnPitch(match, p.player_id, clockMinute);
      const { rating, parts } = liveRating(t, p.position_group, minutes);
      rows.push({
        playerId: p.player_id,
        name: displayName(p),
        side,
        teamName: match[side].name,
        position: p.position_group,
        minutes,
        goals: t.goals,
        assists: t.assists,
        shots: t.shots,
        xg: t.xg ?? (modelOn ? 0 : null),
        xa: t.xa ?? (modelOn ? 0 : null),
        passes: t.passes,
        passPct: t.passes === 0 ? null : (t.passesCompleted / t.passes) * 100,
        touches: t.touches,
        tacklesInterceptions: t.tacklesInterceptions,
        aerialsWon: t.aerialsWon,
        aerialsLost: t.aerialsLost,
        counterpressures: t.counterpressures,
        xt: t.xt,
        events: t.events,
        yellow: null,
        red: null,
        rating,
        ratingParts: parts,
        final: false,
      });
    }
  }
  return rows;
}

/** The API's full-time figures in the same row shape; players not in the line-ups are skipped. */
export function finalRows(match: MatchDetail, players: readonly MatchPlayerStats[]): PlayerRow[] {
  const sideOf = new Map<number, Side>();
  for (const side of ['home', 'away'] as const) sideOf.set(match[side].team_id, side);
  return players.flatMap((p) => {
    const side = sideOf.get(p.team_id);
    if (!side) return [];
    return [
      {
        playerId: p.player_id,
        name: displayName(p),
        side,
        teamName: match[side].name,
        position: p.position_group,
        minutes: p.minutes,
        goals: p.goals,
        assists: p.assists,
        shots: p.shots,
        xg: p.xg,
        xa: p.xa,
        passes: p.passes,
        passPct: p.pass_pct,
        touches: p.touches,
        tacklesInterceptions: p.tackles_interceptions,
        aerialsWon: p.aerials_won,
        aerialsLost: p.aerials_lost,
        counterpressures: p.counterpressures,
        xt: p.xt,
        events: null,
        yellow: p.yellow_cards,
        red: p.red_cards,
        rating: p.rating,
        ratingParts: p.rating_parts,
        final: true,
      },
    ];
  });
}

/** `?follow=` from the URL: distinct player ids that are in the match, at most the tunable limit. */
export function sanitiseFollow(
  raw: readonly number[] | null,
  valid: ReadonlySet<number>,
): number[] {
  const out: number[] = [];
  for (const id of raw ?? []) {
    if (valid.has(id) && !out.includes(id)) out.push(id);
    if (out.length === MAX_FOLLOWED) break;
  }
  return out;
}

export const MAX_FOLLOW = MAX_FOLLOWED;

/** A player's profile, in the competition-season the match belongs to. */
export function playerHref(playerId: number, comp: string): string {
  return `/players/${playerId}?comp=${encodeURIComponent(comp)}`;
}
