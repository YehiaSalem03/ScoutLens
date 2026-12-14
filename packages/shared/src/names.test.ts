import { describe, expect, it } from 'vitest';
import { displayName, shortName } from './names';

describe('player names', () => {
  it('prefers the nickname over the legal name', () => {
    expect(
      displayName({ name: 'Sergio Leonel Agüero del Castillo', nickname: 'Sergio Agüero' }),
    ).toBe('Sergio Agüero');
  });

  it('falls back to the legal name for a missing or blank nickname', () => {
    expect(displayName({ name: 'Theo Walcott', nickname: null })).toBe('Theo Walcott');
    expect(displayName({ name: 'Theo Walcott', nickname: '  ' })).toBe('Theo Walcott');
    expect(displayName({ name: 'Theo Walcott' })).toBe('Theo Walcott');
  });

  it('shortName is the last word of the display name, not of the legal name', () => {
    expect(
      shortName({ name: 'Sergio Leonel Agüero del Castillo', nickname: 'Sergio Agüero' }),
    ).toBe('Agüero');
    expect(shortName({ name: 'Francesc Fàbregas Soler', nickname: 'Cesc Fàbregas' })).toBe(
      'Fàbregas',
    );
    expect(shortName({ name: 'Santiago Cazorla González', nickname: 'Santi Cazorla' })).toBe(
      'Cazorla',
    );
    expect(shortName({ name: 'Alisson' })).toBe('Alisson');
  });
});
