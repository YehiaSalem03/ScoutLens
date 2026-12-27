/**
 * What a data tool returns: plain rows whose numbers are `Figure`s.
 *
 * Design position: a tool never formats a figure or numbers a citation. It says what the number is
 * (value, unit, label, and where one exists the percentile, its band and a sample warning) and the
 * citation layer decides how the model sees it. Values stay at full precision, so they are the
 * same numbers the page endpoints return.
 */
import { TUNABLES, bandOf, displayName, type Band, type PlayerNameParts } from '@scoutlens/shared';
import type { ToolEntity } from '../agent-state';

/** A position rating is a score, not a place in the league, so it is never worded as a percentile. */
export const RATING_UNIT = 'rating out of 100';

export interface Figure {
  type: 'figure';
  value: number;
  unit: string;
  label: string;
  percentile?: number;
  band?: Band;
  sample?: string;
  /** A low number is the good one, so a high percentile means few of these. */
  lower?: true;
  /** Marks a figure that says why a result happened; causal wording needs one. */
  driver?: true;
  /** Who a percentile or rank is read against when not the whole position, in words with no digits. */
  pool?: string;
  /** The size of the pool a rank is out of. */
  of?: number;
}

export interface DataOutcome {
  /** One-line title shown in the tool trace. */
  title: string;
  data: Record<string, unknown>;
  /** Every player and team the rows name. */
  entities: ToolEntity[];
  caveats: string[];
}

export interface FigureExtra {
  percentile?: number | null | undefined;
  sample?: string | null | undefined;
  lower?: boolean;
  driver?: boolean;
  /** For a figure judged by something other than a percentile. */
  band?: Band | null;
  pool?: string | undefined;
  of?: number;
}

/** Labels are worded as a sentence would say them, because the writer copies them. */
export const SET_PIECE_WORDS = {
  for: { xg: 'created', goals: 'scored', shots: 'taken' },
  against: { xg: 'conceded', goals: 'conceded', shots: 'faced' },
} as const;

/** The band of a league rank where 1st is best; not for ranks of style, such as directness. */
export function rankBand(rank: number | null | undefined, of: number): Band | null {
  return typeof rank === 'number' && of > 1 ? bandOf((100 * (of - rank)) / (of - 1)) : null;
}

/** Null when there is no number, so a missing value never turns into a zero. */
export function figure(
  value: number | null | undefined,
  label: string,
  unit = '',
  extra: FigureExtra = {},
): Figure | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const band = bandOf(extra.percentile);
  return {
    type: 'figure',
    value,
    unit,
    label,
    ...(band ? { percentile: extra.percentile as number, band } : {}),
    ...(!band && extra.band ? { band: extra.band } : {}),
    ...(extra.sample ? { sample: extra.sample } : {}),
    ...(band && extra.lower ? { lower: true } : {}),
    ...(extra.driver ? { driver: true } : {}),
    ...(extra.pool ? { pool: extra.pool } : {}),
    ...(extra.of !== undefined ? { of: extra.of } : {}),
  };
}

export function isFigure(x: unknown): x is Figure {
  return typeof x === 'object' && x !== null && (x as { type?: unknown }).type === 'figure';
}

/** A metric label inside a sentence: "Pass completion" is lowered, "VAEP" and "xT added" are not. */
export function inSentence(label: string): string {
  return /^[A-Z][a-z-]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

/** An age as people give it, in whole years; it stays on the birthday side of the rounding. */
export function ageFigure(age: number | null | undefined, name: string): Figure | null {
  return figure(
    age === null || age === undefined ? null : Math.floor(age),
    `${name} age at the season start`,
    'years',
  );
}

/** The warning on a player's figures below the per-90 minutes bar. */
export function sampleNote(minutes: number, bar = TUNABLES.metrics.minMinutesLeague.value) {
  return minutes < bar ? 'small sample: treat as a rough guide' : undefined;
}

/** `displayName`, with the doubled apostrophes some source names carry made single. */
export function shownName(p: PlayerNameParts): string {
  return displayName(p).replaceAll("''", "'");
}

/** Collects the players and teams named in a result, each once. */
export class Entities {
  private readonly seen = new Map<string, ToolEntity>();

  player(id: number, name: string): string {
    this.seen.set(`player:${id}`, { kind: 'player', id, name });
    return name;
  }

  team(id: number | null, name: string | null): string | null {
    if (id !== null && name !== null) this.seen.set(`team:${id}`, { kind: 'team', id, name });
    return name;
  }

  all(): ToolEntity[] {
    return [...this.seen.values()];
  }
}
