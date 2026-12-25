/**
 * The shortlist rule: one list of players for a position, taken across the player types.
 *
 * Design position: ranking everyone on one average marks a specialist down for work that is not
 * their job. So players are ranked within each type, then ordered by their best place in any type:
 * the best of every type comes before the second best of any, and no type can fill the list.
 *
 * The function is pure. The caller decides who is eligible (position and minutes) and passes the
 * types of that one position; a type's `minMinutes` is a search default and is not applied here.
 */
import type { Archetype } from './archetypes';

export interface ShortlistPlayer {
  player_id: number;
  minutes: number;
  /**
   * Percentile by metric id, already direction-adjusted (high is good). Missing or null means the
   * player has no ranked figure, such as a success rate with too few attempts.
   */
  percentiles: Readonly<Record<string, number | null | undefined>>;
}

export type ShortlistType = Pick<Archetype, 'id' | 'weights' | 'thresholds'>;

export interface ShortlistPick {
  player_id: number;
  /** The type the player placed highest in. */
  type_id: string;
  /** Rank within that type, from 1. */
  place: number;
  /** Weighted average of the type's percentiles, 0 to 100. */
  score: number;
}

/**
 * The weighted average of the measures the player has. Null when the type cannot list the player:
 * a floor is missed, a measure with a floor is missing, or none of the weighted measures is there.
 */
function typeScore(player: ShortlistPlayer, type: ShortlistType): number | null {
  for (const floor of type.thresholds) {
    const value = player.percentiles[floor.metric_id];
    if (value === undefined || value === null || value < floor.min) return null;
  }
  let sum = 0;
  let weights = 0;
  for (const { metric_id, weight } of type.weights) {
    const value = player.percentiles[metric_id];
    if (value === undefined || value === null) continue;
    sum += value * weight;
    weights += weight;
  }
  return weights === 0 ? null : sum / weights;
}

/**
 * Up to `limit` players, one row each. Within a type and between players at the same place, ties go
 * to the higher score, then more minutes, then the lower player id. A player with the same place and
 * score in two types is shown under the one listed first.
 */
export function shortlistByType(
  players: readonly ShortlistPlayer[],
  types: readonly ShortlistType[],
  limit: number,
): ShortlistPick[] {
  const best = new Map<number, ShortlistPick & { minutes: number }>();
  for (const type of types) {
    players
      .flatMap((player) => {
        const score = typeScore(player, type);
        const { player_id, minutes } = player;
        return score === null ? [] : [{ player_id, minutes, score }];
      })
      .sort((a, b) => b.score - a.score || b.minutes - a.minutes || a.player_id - b.player_id)
      .forEach((ranked, index) => {
        const place = index + 1;
        const held = best.get(ranked.player_id);
        if (!held || place < held.place || (place === held.place && ranked.score > held.score))
          best.set(ranked.player_id, { ...ranked, type_id: type.id, place });
      });
  }
  return [...best.values()]
    .sort(
      (a, b) =>
        a.place - b.place ||
        b.score - a.score ||
        b.minutes - a.minutes ||
        a.player_id - b.player_id,
    )
    .slice(0, Math.max(0, limit))
    .map(({ player_id, type_id, place, score }) => ({ player_id, type_id, place, score }));
}
