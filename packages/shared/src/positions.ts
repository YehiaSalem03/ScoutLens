/**
 * Where each StatsBomb position name sits on a drawn pitch, shared by the API (team XI) and the
 * web (replay line-ups). Coordinates are percent of the drawn pitch: own goal at the bottom
 * (y = 100), the left wing at x = 0, as a player's own left appears when the team attacks upward.
 */
import type { PositionGroupId } from './metrics-catalog';

export type PitchSide = 'L' | 'C' | 'R';

export interface PitchPosition {
  x: number;
  y: number;
  side: PitchSide;
  group: PositionGroupId;
  /** Plain words for a slot label, e.g. "Right midfield". */
  label: string;
}

/** The 25 names StatsBomb uses in lineups and Starting XI tactics. */
export const STATSBOMB_POSITIONS: Readonly<Record<string, PitchPosition>> = {
  Goalkeeper: { x: 50, y: 92, side: 'C', group: 'GK', label: 'Goalkeeper' },
  'Right Back': { x: 88, y: 72, side: 'R', group: 'FB', label: 'Right back' },
  'Left Back': { x: 12, y: 72, side: 'L', group: 'FB', label: 'Left back' },
  'Right Center Back': { x: 64, y: 77, side: 'R', group: 'CB', label: 'Right centre-back' },
  'Center Back': { x: 50, y: 77, side: 'C', group: 'CB', label: 'Centre-back' },
  'Left Center Back': { x: 36, y: 77, side: 'L', group: 'CB', label: 'Left centre-back' },
  'Right Wing Back': { x: 90, y: 58, side: 'R', group: 'FB', label: 'Right wing-back' },
  'Left Wing Back': { x: 10, y: 58, side: 'L', group: 'FB', label: 'Left wing-back' },
  'Right Defensive Midfield': {
    x: 64,
    y: 63,
    side: 'R',
    group: 'DM_CM',
    label: 'Right defensive midfield',
  },
  'Center Defensive Midfield': {
    x: 50,
    y: 63,
    side: 'C',
    group: 'DM_CM',
    label: 'Defensive midfield',
  },
  'Left Defensive Midfield': {
    x: 36,
    y: 63,
    side: 'L',
    group: 'DM_CM',
    label: 'Left defensive midfield',
  },
  'Right Center Midfield': {
    x: 64,
    y: 45,
    side: 'R',
    group: 'DM_CM',
    label: 'Right centre midfield',
  },
  'Center Midfield': { x: 50, y: 45, side: 'C', group: 'DM_CM', label: 'Centre midfield' },
  'Left Center Midfield': {
    x: 36,
    y: 45,
    side: 'L',
    group: 'DM_CM',
    label: 'Left centre midfield',
  },
  'Right Midfield': { x: 88, y: 44, side: 'R', group: 'AM_W', label: 'Right midfield' },
  'Left Midfield': { x: 12, y: 44, side: 'L', group: 'AM_W', label: 'Left midfield' },
  'Right Attacking Midfield': {
    x: 74,
    y: 32,
    side: 'R',
    group: 'AM_W',
    label: 'Right attacking midfield',
  },
  'Center Attacking Midfield': {
    x: 50,
    y: 32,
    side: 'C',
    group: 'AM_W',
    label: 'Attacking midfield',
  },
  'Left Attacking Midfield': {
    x: 26,
    y: 32,
    side: 'L',
    group: 'AM_W',
    label: 'Left attacking midfield',
  },
  'Right Wing': { x: 86, y: 26, side: 'R', group: 'AM_W', label: 'Right wing' },
  'Left Wing': { x: 14, y: 26, side: 'L', group: 'AM_W', label: 'Left wing' },
  'Right Center Forward': { x: 62, y: 14, side: 'R', group: 'ST', label: 'Right forward' },
  'Left Center Forward': { x: 38, y: 14, side: 'L', group: 'ST', label: 'Left forward' },
  'Center Forward': { x: 50, y: 12, side: 'C', group: 'ST', label: 'Centre forward' },
  'Secondary Striker': { x: 50, y: 22, side: 'C', group: 'ST', label: 'Second striker' },
};

/** Pitch position for a StatsBomb position name; null for an unknown one (e.g. "Substitute"). */
export function pitchPositionOf(position: string | null | undefined): PitchPosition | null {
  if (!position) return null;
  return STATSBOMB_POSITIONS[position] ?? null;
}

/**
 * A formation as the source stores it ("4231", also "442" or "41212") written for people:
 * "4-2-3-1". Anything that is not digits comes back unchanged, because a guess would be a made-up fact.
 */
export function formationLabel(formation: string | number): string {
  const digits = String(formation);
  return /^\d{3,6}$/.test(digits) ? digits.split('').join('-') : digits;
}
