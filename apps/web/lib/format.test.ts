import { describe, expect, it } from 'vitest';
import {
  compLabel,
  displayName,
  eventLabel,
  formatAge,
  formatPer90,
  positionLabel,
  signed,
  slotName,
} from './format';

describe('format', () => {
  it('formats ages as whole years and unknown as a dash', () => {
    expect(formatAge(30.472279260780287)).toBe('30');
    expect(formatAge(22)).toBe('22');
    expect(formatAge(null)).toBe('–');
  });

  it('labels positions and never reuses the unknown-age string for a missing one', () => {
    expect(positionLabel('DM_CM')).toBe('Midfielder');
    expect(positionLabel('AM_W')).toBe('Attacking mid / winger');
    expect(positionLabel(null)).toBe('–');
  });

  it('turns slot ids into words', () => {
    expect(slotName('CB2')).toBe('Centre-back 2');
    expect(slotName('DM_CM1')).toBe('Midfielder 1');
    expect(slotName('ZZ9')).toBe('ZZ9');
  });

  it('prefers the nickname', () => {
    expect(displayName({ name: 'Wayne Mark Rooney', nickname: 'Wayne Rooney' })).toBe(
      'Wayne Rooney',
    );
    expect(displayName({ name: 'Wayne Mark Rooney', nickname: null })).toBe('Wayne Mark Rooney');
    expect(displayName({ name: 'Wayne Mark Rooney' })).toBe('Wayne Mark Rooney');
  });

  it('writes the per-90 unit once', () => {
    expect(formatPer90(3.871, 'per 90')).toBe('3.87 per 90');
    expect(formatPer90(3.871, 'per 90')).not.toMatch(/per 90.*per 90/);
    expect(formatPer90(71.26, '%')).toBe('71.3%');
  });

  it('signs numbers explicitly', () => {
    expect(signed(15.2)).toBe('+15.2');
    expect(signed(-3)).toBe('-3.0');
    expect(signed(2, 0)).toBe('+2');
  });

  it('labels competition-seasons from a known list, else readably', () => {
    const known = [{ comp_season: '2_27', competition: 'Premier League', season: '2015/2016' }];
    expect(compLabel('2_27', known)).toBe('Premier League 2015/2016');
    expect(compLabel('2_27')).toBe('Competition 2, season 27');
  });

  it('cleans event types', () => {
    expect(eventLabel('Ball Receipt*')).toBe('Ball receipt');
    expect(eventLabel('Some New Thing*')).toBe('Some new thing');
  });
});
