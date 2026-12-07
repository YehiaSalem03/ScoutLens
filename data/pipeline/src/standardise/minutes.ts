/**
 * Minutes played, derived from a lineup's `positions[]` spells.
 *
 * Design position: minutes are ELAPSED PLAY TIME, so a spell that crosses half time
 * must include first-half stoppage time, and a player who finishes the match must
 * include second-half stoppage. A naive `to - from` on the clock string loses both
 * (a full-match player would get 90.0 instead of the real 95.8). Each period's real
 * end comes from its Half End event; periods are stacked, not assumed to be 45 long.
 */

/** Nominal clock start of each period in seconds (StatsBomb's clock: 45:00 starts period 2). */
export const PERIOD_START_CLOCK_S: Record<number, number> = { 1: 0, 2: 2700, 3: 5400, 4: 6300 };

/** Periods that count as match time. Period 5 is a penalty shoot-out: no minutes accrue. */
export const MAX_PLAYING_PERIOD = 4;

export interface PositionSpell {
  from: string;
  to: string | null;
  from_period: number;
  to_period: number | null;
}

/** "MM:SS" clock string (minutes may exceed 59, e.g. "93:40") to seconds, or null. */
export function parseClock(clock: unknown): number | null {
  if (typeof clock !== 'string') return null;
  const m = /^(\d+):(\d{2})(?:\.\d+)?$/.exec(clock.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Event timestamp "HH:MM:SS.mmm" (time within the period) to milliseconds, or null. */
export function parseTimestampMs(ts: unknown): number | null {
  if (typeof ts !== 'string') return null;
  const m = /^(\d+):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(ts.trim());
  if (!m) return null;
  const ms = m[4] ? Number(m[4].padEnd(3, '0')) : 0;
  return ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + ms;
}

/** Clock second at which each period really ended (from Half End events), keyed by period. */
export type PeriodEndsClockS = Record<number, number>;

/** The last period that counts as match time, given the period ends we know. */
export function lastPlayingPeriod(ends: PeriodEndsClockS): number {
  const periods = Object.keys(ends)
    .map(Number)
    .filter((p) => p <= MAX_PLAYING_PERIOD);
  return periods.length ? Math.max(...periods) : 1;
}

/**
 * Seconds a player was on the pitch for one spell, or null when the spell cannot be
 * resolved (unparseable clock, or a period we have no end for).
 * An open-ended spell (`to` null) runs to the real end of the last playing period.
 */
export function spellSeconds(spell: PositionSpell, ends: PeriodEndsClockS): number | null {
  const fromClock = parseClock(spell.from);
  if (fromClock === null) return null;
  const fromPeriod = spell.from_period;
  const last = lastPlayingPeriod(ends);
  const open = spell.to === null || spell.to === undefined;
  const toPeriod = open ? last : (spell.to_period ?? fromPeriod);
  const toClock = open ? (ends[last] ?? null) : parseClock(spell.to);
  if (toClock === null) return null;
  let total = 0;
  for (let p = fromPeriod; p <= toPeriod; p++) {
    const start = PERIOD_START_CLOCK_S[p];
    const end = ends[p];
    const lo = p === fromPeriod ? fromClock : start;
    const hi = p === toPeriod ? toClock : end;
    if (lo === undefined || hi === undefined) return null;
    total += Math.max(0, hi - lo);
  }
  return total;
}

/** Minutes for a whole lineup entry: the sum of its spells, or null if any spell is unresolvable. */
export function minutesPlayed(spells: PositionSpell[], ends: PeriodEndsClockS): number | null {
  if (spells.length === 0) return null;
  let seconds = 0;
  for (const spell of spells) {
    const s = spellSeconds(spell, ends);
    if (s === null) return null;
    seconds += s;
  }
  return seconds / 60;
}
