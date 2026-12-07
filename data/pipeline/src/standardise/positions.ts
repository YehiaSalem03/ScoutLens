/**
 * Position groups (docs/PLAN.md s9): GK, CB, FB (incl. wing backs), DM_CM, AM_W, ST.
 *
 * Design position: a player's group for a season is the MODE BY MINUTES of the
 * groups he played in, never the first listed position (trap 5): a winger moved to
 * full back for 60 minutes is a full back that day. The same function is used per
 * match here and per season by the player metrics later.
 */

export type PositionGroup = 'GK' | 'CB' | 'FB' | 'DM_CM' | 'AM_W' | 'ST';

/**
 * Mapping from StatsBomb's 25 position names. Wide midfielders (Left/Right
 * Midfield) go with wingers (AM_W) because they play the same channel.
 */
const GROUP_BY_POSITION: Record<string, PositionGroup> = {
  Goalkeeper: 'GK',
  'Center Back': 'CB',
  'Left Center Back': 'CB',
  'Right Center Back': 'CB',
  'Left Back': 'FB',
  'Right Back': 'FB',
  'Left Wing Back': 'FB',
  'Right Wing Back': 'FB',
  'Center Defensive Midfield': 'DM_CM',
  'Left Defensive Midfield': 'DM_CM',
  'Right Defensive Midfield': 'DM_CM',
  'Center Midfield': 'DM_CM',
  'Left Center Midfield': 'DM_CM',
  'Right Center Midfield': 'DM_CM',
  'Left Midfield': 'AM_W',
  'Right Midfield': 'AM_W',
  'Center Attacking Midfield': 'AM_W',
  'Left Attacking Midfield': 'AM_W',
  'Right Attacking Midfield': 'AM_W',
  'Left Wing': 'AM_W',
  'Right Wing': 'AM_W',
  'Center Forward': 'ST',
  'Left Center Forward': 'ST',
  'Right Center Forward': 'ST',
  'Secondary Striker': 'ST',
};

/** Group for a StatsBomb position name; null for an unknown name (e.g. "Substitute"). */
export function positionGroupOf(position: string | null | undefined): PositionGroup | null {
  if (!position) return null;
  return GROUP_BY_POSITION[position] ?? null;
}

/**
 * The group with the most total minutes. Ties go to the group seen first (spells are
 * in match order), so the answer is deterministic. Spells with no group are ignored.
 */
export function modePositionGroup(
  spells: { positionGroup: string | null; minutes: number }[],
): string | null {
  const totals = new Map<string, number>();
  for (const s of spells) {
    if (!s.positionGroup) continue;
    totals.set(s.positionGroup, (totals.get(s.positionGroup) ?? 0) + s.minutes);
  }
  let best: string | null = null;
  let bestMinutes = -1;
  for (const [group, minutes] of totals) {
    if (minutes > bestMinutes) {
      best = group;
      bestMinutes = minutes;
    }
  }
  return best;
}
