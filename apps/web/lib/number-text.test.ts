import { describe, expect, it } from 'vitest';
import { formatPer90, signed as fromFormat } from './format';
import { fixed, signed } from './number-text';
import { signed as fromSquadLab } from './squad-lab-params';
import { strings } from './strings';

describe('a value that rounds to zero', () => {
  it('never shows a minus sign', () => {
    for (const value of [-0.001, -0, 0]) {
      expect(fixed(value, 2)).toBe('0.00');
      expect(signed(value, 2)).toBe('0.00');
      expect(formatPer90(value, 'per 90')).toBe('0.00 per 90');
      expect(formatPer90(value, '%')).toBe('0.0%');
      expect(strings.profile.vaep.value(value)).toBe('0.00');
      expect(strings.profile.vaep.perNinety(value)).toBe('0.00 per 90');
      expect(strings.profile.vaep.split(value, value)).toBe(
        '0.00 from chances, 0.00 from preventing them',
      );
    }
  });

  it('leaves every other value signed', () => {
    expect(signed(0.006, 2)).toBe('+0.01');
    expect(signed(-0.006, 2)).toBe('-0.01');
    expect(fixed(-0.006, 2)).toBe('-0.01');
    expect(fromFormat).toBe(signed);
    expect(fromSquadLab).toBe(signed);
  });
});
