import { describe, expect, it } from 'vitest';
import type { Db } from '../../../data/duckdb.service';
import { fold, matchNames, seasonId } from './resolve';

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

describe('seasonId', () => {
  const season = (comp_season: string, name: string, season_name: string) => ({
    comp_season,
    name,
    season_name,
  });
  const db = (...rows: ReturnType<typeof season>[]) => ({ all: async () => rows }) as unknown as Db;
  const league = season('1_1', 'Test League', '2015/2016');

  it('takes the id or the words a model writes for it', async () => {
    for (const comp of ['1_1', 'Test League 2015/2016', '2015/16', 'test league 2015-16'])
      expect(await seasonId(db(league), comp)).toBe('1_1');
  });

  it('tells two leagues of one year apart by name', async () => {
    const other = season('2_1', 'Other League', '2015/2016');
    expect(await seasonId(db(league, other), 'Other League 2015/16')).toBe('2_1');
    await expect(seasonId(db(league, other), '2015/16')).rejects.toThrow(/Loaded: Test League/);
  });

  it('never answers a season that is not loaded from another one', async () => {
    await expect(seasonId(db(league), 'Test League 2020/21')).rejects.toThrow(/No season/);
  });
});
