import { describe, expect, it } from 'vitest';
import { SHADOW_FORMATION_IDS, shadowSlotIds, shadowSlots } from './shadow-formations';

describe('shadow formations', () => {
  it.each(SHADOW_FORMATION_IDS)('%s has eleven slots with unique ids and one goalkeeper', (id) => {
    const slots = shadowSlots(id);
    expect(slots).toHaveLength(11);
    expect(new Set(slots.map((s) => s.slot_id)).size).toBe(11);
    expect(slots.filter((s) => s.position_group === 'GK')).toHaveLength(1);
    for (const s of slots) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(100);
    }
  });

  it('numbers slots left to right within a position group, like the squad lab', () => {
    expect(shadowSlotIds('4-2-3-1')).toEqual(
      expect.arrayContaining([
        'GK1',
        'FB1',
        'FB2',
        'CB1',
        'CB2',
        'DM_CM1',
        'DM_CM2',
        'AM_W1',
        'AM_W2',
        'AM_W3',
        'ST1',
      ]),
    );
    const fullbacks = shadowSlots('4-2-3-1').filter((s) => s.position_group === 'FB');
    expect(fullbacks.find((s) => s.slot_id === 'FB1')?.x).toBeLessThan(
      fullbacks.find((s) => s.slot_id === 'FB2')?.x ?? 0,
    );
  });

  it('falls back to the default shape for an unknown id', () => {
    expect(shadowSlotIds('9-9-9')).toEqual(shadowSlotIds('4-2-3-1'));
  });
});
