import type { PlayerSearchRow } from '@/lib/api';
import { MAX_COMPARE, MIN_COMPARE, compareHref } from '@/lib/compare-params';
import { displayName } from '@/lib/format';

/** The position groups the empty Compare screen suggests from: where a head-to-head is most asked for. */
export const SUGGESTION_GROUPS = ['ST', 'AM_W', 'DM_CM'] as const;
export type SuggestionGroup = (typeof SUGGESTION_GROUPS)[number];

export interface Suggestion {
  group: SuggestionGroup;
  players: { playerId: number; name: string }[];
  href: string;
}

/**
 * One ready-made comparison per position group: the top of that group's ranking, one row per
 * player (a search without a competition returns a row per season). A group with fewer than the
 * minimum for a comparison is left out, so every suggestion is a link that works.
 */
export function buildSuggestions(
  results: readonly { group: SuggestionGroup; rows: readonly PlayerSearchRow[] }[],
  comp?: string | null,
): Suggestion[] {
  return results.flatMap(({ group, rows }) => {
    const seen = new Set<number>();
    const players = rows
      .filter((r) => !seen.has(r.player_id) && seen.add(r.player_id))
      .slice(0, MAX_COMPARE)
      .map((r) => ({ playerId: r.player_id, name: displayName(r) }));
    return players.length >= MIN_COMPARE
      ? [
          {
            group,
            players,
            href: compareHref(
              players.map((p) => p.playerId),
              comp,
            ),
          },
        ]
      : [];
  });
}
