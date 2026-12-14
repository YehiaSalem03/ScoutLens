import type { Card } from '@scoutlens/shared';
import { readShots, type ShotPoint } from '@/components/pitch/parse';

export interface BoardTally {
  shots: ShotPoint[];
  goals: number;
  npxg: number;
}

/**
 * The numbers the hero leads with: non-penalty shots, the goals among them and their summed xG.
 * Penalties are left out of both sides, so the goals-from-expected comparison is like for like.
 * Null when the card has no usable shots (failed, empty or a player who never shot).
 */
export function boardTally(card: Card | null): BoardTally | null {
  if (!card || !card.has_data) return null;
  const shots = readShots(card.rows).filter((s) => !s.penalty);
  if (shots.length === 0) return null;
  return {
    shots,
    goals: shots.filter((s) => s.cls === 'goal').length,
    npxg: shots.reduce((sum, s) => sum + (s.xg ?? 0), 0),
  };
}
