import { describe, expect, it } from 'vitest';
import { fold, matchNames } from './resolve';

const rows = [
  { shown: 'Sergio Agüero', full: 'Sergio Leonel Agüero del Castillo' },
  { shown: "N'Golo Kanté", full: "N''Golo Kanté" },
  { shown: 'Ashley Young', full: 'Ashley Simon Young' },
  { shown: 'Luke Young', full: 'Luke Paul Young' },
  { shown: 'David Silva', full: 'David Josué Jiménez Silva' },
  { shown: 'West Bromwich Albion', full: 'West Bromwich Albion' },
];
const find = (query: string) => matchNames(rows, (r) => r, query).map((r) => r.shown);

describe('name resolution', () => {
  it('matches the known name, the full name and the surname, accents or not', () => {
    expect(find('sergio aguero')).toEqual(['Sergio Agüero']);
    expect(find('Sergio Leonel Agüero del Castillo')).toEqual(['Sergio Agüero']);
    expect(find('Aguero')).toEqual(['Sergio Agüero']);
    expect(find('ngolo kante')).toEqual(["N'Golo Kanté"]);
    expect(find('Jimenez')).toEqual(['David Silva']);
    expect(find('west brom')).toEqual(['West Bromwich Albion']);
  });

  it('returns every player a shared surname could mean', () => {
    expect(find('Young')).toEqual(['Ashley Young', 'Luke Young']);
    expect(find('Luke Young')).toEqual(['Luke Young']);
    expect(find('Zidane')).toEqual([]);
    expect(find('  ')).toEqual([]);
  });

  it('folds letters Unicode leaves whole', () => {
    expect(fold('Ødegaard Łukasz')).toBe('odegaard lukasz');
  });
});
