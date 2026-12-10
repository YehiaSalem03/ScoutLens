/**
 * Match-count windows: the comparison unit for form, trend and "last N".
 *
 * Design position: football seasons have no calendar rhythm a date range can
 * respect (international breaks, postponements, a player who missed a month),
 * so a window is "the last N matches of this team", not "the last 30 days".
 * Calendar presets from the reference periods module are deliberately dropped;
 * what is kept is the behaviour that makes comparisons honest:
 *
 * - `previous()` is exactly as long as the window it precedes. Comparing a
 *   5-match run against a 3-match remainder would call a small sample a decline.
 * - When there are fewer than 2N matches there is no comparison and a reason,
 *   never a shorter "previous" window quietly standing in for a full one.
 * - A window still filling is flagged `partial`, so the UI can say so.
 * - An unknown preset falls back to the whole season rather than throwing: a
 *   bad query parameter must not blank a dashboard.
 */
import { z } from 'zod';
import { TUNABLES } from './tunables';

export const WINDOW_PRESETS = ['last_5', 'last_10', 'season'] as const;
export type WindowPreset = (typeof WINDOW_PRESETS)[number];

/** The window as a card reports it (`Card.period`, `Dashboard.period`). Match numbers are 1-based and inclusive. */
export const WindowDescriptorSchema = z.object({
  preset: z.enum(WINDOW_PRESETS),
  label: z.string(),
  start_match: z.number().int().min(0),
  end_match: z.number().int().min(0),
  matches: z.number().int().min(0),
  partial: z.boolean(),
});
export type WindowDescriptor = z.infer<typeof WindowDescriptorSchema>;

/** One competition-season: the pool a percentile, a table or a window is computed within. */
export const CompSeasonScopeSchema = z.object({
  competition_id: z.number().int(),
  season_id: z.number().int(),
});
export type CompSeasonScope = z.infer<typeof CompSeasonScopeSchema>;

export type PreviousWindow =
  | { readonly window: MatchWindow; readonly reason: null }
  | { readonly window: null; readonly reason: string };

export interface ResolveOptions {
  /** Matches the season will contain once complete; lets `season` report `partial`. */
  readonly seasonMatchesExpected?: number;
}

export class MatchWindow {
  private constructor(
    readonly preset: WindowPreset,
    readonly label: string,
    /** Index into the chronological match list, inclusive. */
    readonly startIndex: number,
    /** Index into the chronological match list, exclusive. */
    readonly endIndex: number,
    /** Matches the team has played in total. */
    readonly totalMatches: number,
    readonly partial: boolean,
  ) {}

  /** Builds the window for `preset` over a team's `totalMatches` played matches (chronological). */
  static resolve(
    preset: string | null | undefined,
    totalMatches: number,
    options: ResolveOptions = {},
  ): MatchWindow {
    const total = Math.max(0, Math.floor(totalMatches));
    const key = (preset ?? 'season').trim().toLowerCase();
    const requested =
      key === 'last_5'
        ? TUNABLES.windows.last5Matches.value
        : key === 'last_10'
          ? TUNABLES.windows.last10Matches.value
          : null;
    if (requested === null) {
      const expected = options.seasonMatchesExpected;
      return new MatchWindow(
        'season',
        'season',
        0,
        total,
        total,
        expected !== undefined && total < expected,
      );
    }
    const start = Math.max(0, total - requested);
    return new MatchWindow(
      key as WindowPreset,
      `last ${requested} matches`,
      start,
      total,
      total,
      total < requested,
    );
  }

  /** Number of matches inside the window. */
  get size(): number {
    return this.endIndex - this.startIndex;
  }

  /**
   * The immediately preceding window of identical length, or a reason there is
   * none. Season windows have no predecessor inside the same season.
   */
  previous(): PreviousWindow {
    if (this.preset === 'season') {
      return {
        window: null,
        reason: 'A full-season window has no earlier matches to compare with.',
      };
    }
    const length = this.size;
    if (this.partial || this.startIndex < length) {
      return {
        window: null,
        reason: `Comparing with the previous ${length || 'N'} matches needs at least ${
          2 * (length || 1)
        } played; only ${this.totalMatches} so far.`,
      };
    }
    return {
      window: new MatchWindow(
        this.preset,
        `previous ${length} matches`,
        this.startIndex - length,
        this.startIndex,
        this.totalMatches,
        false,
      ),
      reason: null,
    };
  }

  /** The slice of a chronological match list this window covers. */
  select<T>(matches: readonly T[]): T[] {
    return matches.slice(this.startIndex, this.endIndex);
  }

  toJSON(): WindowDescriptor {
    return {
      preset: this.preset,
      label: this.label,
      start_match: this.size === 0 ? 0 : this.startIndex + 1,
      end_match: this.endIndex,
      matches: this.size,
      partial: this.partial,
    };
  }
}

export interface AlignedMatch {
  readonly matchId: string;
  /** 1-based position among the team's matches; the x axis of a form trend. */
  readonly matchNumber: number;
  /** The player's value, or null when they did not play: absence is not zero. */
  readonly value: number | null;
  /** True when the player missed the match, so the chart can mark the gap. */
  readonly missed: boolean;
}

/**
 * Lays a player's per-match values over the team's full match list. Matches
 * the player missed stay in the series as `null` with a marker. Dropping them
 * would compress the x axis and make a month-long injury look like consecutive
 * form.
 */
export function alignToTeamMatches(
  teamMatchIds: readonly string[],
  valuesByMatch: ReadonlyMap<string, number>,
): AlignedMatch[] {
  return teamMatchIds.map((matchId, index) => {
    const value = valuesByMatch.get(matchId);
    return {
      matchId,
      matchNumber: index + 1,
      value: value ?? null,
      missed: value === undefined,
    };
  });
}
