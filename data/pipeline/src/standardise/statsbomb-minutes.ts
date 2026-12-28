/** Time on the pitch: real period lengths, and each player's position spells and minutes. */
import { int, nameOf } from '../coerce.ts';
import { obj } from './statsbomb-json.ts';
import type { Json } from './statsbomb-json.ts';
import { MAX_PLAYING_PERIOD, minutesPlayed, parseTimestampMs, spellSeconds } from './minutes.ts';
import type { PeriodEndsClockS, PositionSpell } from './minutes.ts';
import { positionGroupOf } from './positions.ts';
import type { StdPositionSpell } from './types.ts';

/** Nominal real length of a period when its Half End event is missing (ms). */
const NOMINAL_PERIOD_MS: Record<number, number> = {
  1: 45 * 60_000,
  2: 45 * 60_000,
  3: 15 * 60_000,
  4: 15 * 60_000,
};

export interface PeriodTimings {
  /** Real length of each period in ms. */
  durationMs: Record<number, number>;
  /** Clock second at which each period ended. */
  endClockS: PeriodEndsClockS;
}

/**
 * Real period lengths and end clocks, from Half End events (fallback: the last event
 * of the period). Lineup spells and the elapsed-time axis both depend on these.
 */
export function periodTimings(events: Json[]): PeriodTimings {
  const durationMs: Record<number, number> = {};
  const endClockS: PeriodEndsClockS = {};
  const latest = new Map<number, { ms: number; clock: number }>();
  for (const ev of events) {
    const period = int(ev['period']);
    if (period === null || period > MAX_PLAYING_PERIOD) continue;
    const ms = parseTimestampMs(ev['timestamp']);
    const minute = int(ev['minute']);
    const second = int(ev['second']);
    if (ms === null || minute === null || second === null) continue;
    const clock = minute * 60 + second;
    if (nameOf(ev['type']) === 'Half End') {
      durationMs[period] = ms;
      endClockS[period] = clock;
    }
    const seen = latest.get(period);
    if (!seen || ms > seen.ms) latest.set(period, { ms, clock });
  }
  for (const [period, seen] of latest) {
    if (durationMs[period] === undefined) {
      durationMs[period] = seen.ms;
      endClockS[period] = seen.clock;
    }
  }
  return { durationMs, endClockS };
}

export function periodOffsetMs(period: number, timings: PeriodTimings): number {
  let offset = 0;
  for (let p = 1; p < period; p++) offset += timings.durationMs[p] ?? NOMINAL_PERIOD_MS[p] ?? 0;
  return offset;
}

/** One entry of a lineup's `positions`. */
export interface LineupSpell {
  spell: PositionSpell;
  position: string;
  startReason: string | null;
}

export function readSpells(positions: unknown): LineupSpell[] {
  const rawSpells = Array.isArray(positions) ? positions : [];
  const typed: LineupSpell[] = [];
  for (const s of rawSpells) {
    const o = obj(s);
    if (!o) continue;
    typed.push({
      spell: {
        from: String(o['from'] ?? ''),
        to: typeof o['to'] === 'string' ? o['to'] : null,
        from_period: int(o['from_period']) ?? 1,
        to_period: int(o['to_period']),
      },
      position: String(o['position'] ?? ''),
      startReason: typeof o['start_reason'] === 'string' ? o['start_reason'] : null,
    });
  }
  return typed;
}

/** The minutes of each spell, and of the player's whole match. */
export function playingTime(
  typed: LineupSpell[],
  endClockS: PeriodEndsClockS,
  ids: { match_id: number; player_id: number; team_id: number },
): { spells: StdPositionSpell[]; minutes: number | null } {
  const spells: StdPositionSpell[] = typed.map((t) => ({
    ...ids,
    position: t.position,
    position_group: positionGroupOf(t.position),
    minutes: (spellSeconds(t.spell, endClockS) ?? 0) / 60,
  }));
  const minutes = minutesPlayed(
    typed.map((t) => t.spell),
    endClockS,
  );
  return { spells, minutes };
}
