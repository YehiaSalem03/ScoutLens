/**
 * The formation the squad lab draws: one fixed 4-2-3-1.
 *
 * Design position: StatsBomb lineups give positions per spell, not a formation, and a team's
 * shape changes match to match, so inferring one would invent a fact. A fixed slot layout keyed
 * by position group is a display convention, and the lineup says so in its caveats. The occupant
 * of each slot is the team's n-th player in that group by minutes.
 */
import type { PositionGroupId } from '@scoutlens/shared';

export const FORMATION_NAME = '4-2-3-1';

export interface SlotSpec {
  slot_id: string;
  position_group: PositionGroupId;
  /** Index within the group, 0-based: the occupant is that rank by minutes. */
  rank: number;
  /** Pitch position in percent, own goal at the bottom (y = 100), left wing at x = 0. */
  x: number;
  y: number;
}

export const FORMATION_SLOTS: readonly SlotSpec[] = [
  { slot_id: 'GK1', position_group: 'GK', rank: 0, x: 50, y: 92 },
  { slot_id: 'FB1', position_group: 'FB', rank: 0, x: 12, y: 72 },
  { slot_id: 'CB1', position_group: 'CB', rank: 0, x: 37, y: 76 },
  { slot_id: 'CB2', position_group: 'CB', rank: 1, x: 63, y: 76 },
  { slot_id: 'FB2', position_group: 'FB', rank: 1, x: 88, y: 72 },
  { slot_id: 'DM_CM1', position_group: 'DM_CM', rank: 0, x: 38, y: 55 },
  { slot_id: 'DM_CM2', position_group: 'DM_CM', rank: 1, x: 62, y: 55 },
  { slot_id: 'AM_W1', position_group: 'AM_W', rank: 0, x: 18, y: 33 },
  { slot_id: 'AM_W2', position_group: 'AM_W', rank: 1, x: 50, y: 35 },
  { slot_id: 'AM_W3', position_group: 'AM_W', rank: 2, x: 82, y: 33 },
  { slot_id: 'ST1', position_group: 'ST', rank: 0, x: 50, y: 12 },
];

export const SLOT_IDS = FORMATION_SLOTS.map((s) => s.slot_id);
