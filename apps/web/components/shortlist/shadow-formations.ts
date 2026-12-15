/**
 * The shapes a shadow team can take. The squad lab draws the team's own most-used formation from
 * match data, with slots placed by StatsBomb position name; the shadow team uses the same position
 * table and the same slot ids (`GROUP` plus a rank from left to right, back to front), so a slot
 * here is a slot there. Each shape is a list of StatsBomb position names.
 */
import { pitchPositionOf, type PositionGroupId } from '@scoutlens/shared';

export interface ShadowSlot {
  slot_id: string;
  position_group: PositionGroupId;
  label: string;
  x: number;
  y: number;
}

const GK = 'Goalkeeper';
const BACK_FOUR = ['Left Back', 'Left Center Back', 'Right Center Back', 'Right Back'];
const BACK_THREE = ['Left Center Back', 'Center Back', 'Right Center Back'];

export const SHADOW_FORMATIONS: Readonly<Record<string, readonly string[]>> = {
  '4-2-3-1': [
    GK,
    ...BACK_FOUR,
    'Left Defensive Midfield',
    'Right Defensive Midfield',
    'Left Attacking Midfield',
    'Center Attacking Midfield',
    'Right Attacking Midfield',
    'Center Forward',
  ],
  '4-3-3': [
    GK,
    ...BACK_FOUR,
    'Center Defensive Midfield',
    'Left Center Midfield',
    'Right Center Midfield',
    'Left Wing',
    'Right Wing',
    'Center Forward',
  ],
  '4-4-2': [
    GK,
    ...BACK_FOUR,
    'Left Midfield',
    'Left Center Midfield',
    'Right Center Midfield',
    'Right Midfield',
    'Left Center Forward',
    'Right Center Forward',
  ],
  '4-1-4-1': [
    GK,
    ...BACK_FOUR,
    'Center Defensive Midfield',
    'Left Midfield',
    'Left Center Midfield',
    'Right Center Midfield',
    'Right Midfield',
    'Center Forward',
  ],
  '3-5-2': [
    GK,
    ...BACK_THREE,
    'Left Wing Back',
    'Left Center Midfield',
    'Center Defensive Midfield',
    'Right Center Midfield',
    'Right Wing Back',
    'Left Center Forward',
    'Right Center Forward',
  ],
};

export const SHADOW_FORMATION_IDS = Object.keys(SHADOW_FORMATIONS);
export const DEFAULT_SHADOW_FORMATION = '4-2-3-1';

/** Slots of a formation, back to front then left to right; an unknown id gets the default shape. */
export function shadowSlots(formation: string): ShadowSlot[] {
  const shape = SHADOW_FORMATIONS[formation] ?? SHADOW_FORMATIONS[DEFAULT_SHADOW_FORMATION] ?? [];
  const placed = shape.flatMap((name) => {
    const pos = pitchPositionOf(name);
    return pos ? [{ pos }] : [];
  });
  // Ids are ranked left to right, then back to front, like the squad lab's.
  const rank = new Map<number, number>();
  const nth = new Map<PositionGroupId, number>();
  placed
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.pos.x - b.p.pos.x || b.p.pos.y - a.p.pos.y)
    .forEach(({ p, i }) => {
      const n = (nth.get(p.pos.group) ?? 0) + 1;
      nth.set(p.pos.group, n);
      rank.set(i, n);
    });
  return placed
    .map(({ pos }, i) => ({
      slot_id: `${pos.group}${rank.get(i)}`,
      position_group: pos.group,
      label: pos.label,
      x: pos.x,
      y: pos.y,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
}

export const shadowSlotIds = (formation: string): string[] =>
  shadowSlots(formation).map((s) => s.slot_id);
