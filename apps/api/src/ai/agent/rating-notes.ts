/**
 * The notes code adds to an answer that shows position ratings.
 *
 * Design position: a 6 and an 8 do different jobs, and the weights behind a rating are judgement,
 * whatever the model chose to write. So both notes are built from what was looked up and shown,
 * never from the model's words. A player between roles counts as neither a 6 nor an 8.
 */
import { DIFFERENT_JOBS, jobsNotice } from '../../compare/compare.cards';
import { RATING_LIMITS, RATING_PLURALS } from '../../players/rating-card';
import { CHAT_LIMITS } from '../limits';
import { isFigure, RATING_UNIT, type Figure } from './data/figures';
import { recordOf, rowsOf, textOf, type ToolResult } from './results';

/** A score shows as a whole number, as on the player page. */
export const wholeScore = (rating: Figure): string => String(Math.round(rating.value));

/** A midfield pool in the few characters a table cell has. */
export function shortPool(pool: string): string {
  if (pool === RATING_PLURALS.MID6) return '6s';
  return pool === RATING_PLURALS.MID8 ? '8s' : pool;
}

/** The players of one midfield group that the turn reported on, else the first one it listed. */
function playersOf(
  results: readonly ToolResult[],
  group: 'MID6' | 'MID8',
  midfield: 'six' | 'eight',
): string[] {
  const reported = results.flatMap((r) => {
    if (r.tool !== 'player_report') return [];
    const rating = recordOf(r.data['position_rating']);
    const rank = rating['rank'];
    return !rating['between_roles'] && isFigure(rank) && rank.pool === RATING_PLURALS[group]
      ? [textOf(r.data['name'])]
      : [];
  });
  if (reported.length > 0) return [...new Set(reported)];
  for (const r of results) {
    if (r.tool !== 'rank_players' || recordOf(r.args)['midfield'] !== midfield) continue;
    const first = rowsOf(r.data['players']).find((p) => !p['between_roles']);
    if (first) return [textOf(first['name'])];
  }
  return [];
}

/** Said when the turn looked up both a 6 and an 8; a card that already says it is not repeated. */
export function jobsNote(results: readonly ToolResult[]): string | null {
  const given = results.flatMap((r) => r.caveats).find((c) => c.endsWith(DIFFERENT_JOBS));
  return (
    given ?? jobsNotice(playersOf(results, 'MID6', 'six'), playersOf(results, 'MID8', 'eight'))
  );
}

export interface ShownFigure {
  unit?: string | undefined;
  label: string;
}

const isRating = ({ unit, label }: ShownFigure): boolean =>
  unit === RATING_UNIT ||
  unit === 'would rank' ||
  (unit === 'rank' && label.includes('rating, rank of'));

export function limitsNote(shown: readonly ShownFigure[]): string | null {
  return shown.some(isRating) ? RATING_LIMITS : null;
}

/** The rating notes go first, so the limit on notes never pushes them out. */
export function withRatingNotes(
  results: readonly ToolResult[],
  shown: readonly ShownFigure[],
  caveats: readonly string[],
): string[] {
  const notes = [jobsNote(results), limitsNote(shown), ...caveats].filter((c) => c !== null);
  return [...new Set(notes)].slice(0, CHAT_LIMITS.caveats.value);
}

/** Every figure in the reports and lists, which is what a computed answer shows. */
export function listedFigures(results: readonly ToolResult[]): Figure[] {
  const figuresIn = (value: unknown): Figure[] => {
    if (isFigure(value)) return [value];
    return value && typeof value === 'object' ? Object.values(value).flatMap(figuresIn) : [];
  };
  return results
    .filter((r) => r.tool === 'player_report' || r.tool === 'rank_players')
    .flatMap((r) => figuresIn(r.data));
}
