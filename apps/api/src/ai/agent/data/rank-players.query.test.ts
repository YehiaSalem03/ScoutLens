import { describe, expect, it } from 'vitest';
import { figure, shownName } from './figures';
import { weakestStandings } from './rank-players.ranking';

describe('weakestStandings', () => {
  it('scores each player by the metric they are worst at among the others', () => {
    const [specialist, allRounder, neither] = weakestStandings([
      { values: [0.9, 0.5, 0.1], lower: false },
      { values: [0.0, 0.2, 0.1], lower: false },
    ]);
    expect(allRounder!.weakest).toBeGreaterThan(specialist!.weakest);
    expect(allRounder!.weakest).toBeGreaterThan(neither!.weakest);
  });

  it('reads a fewer-is-better metric the other way round', () => {
    const [few, many] = weakestStandings([{ values: [1, 4], lower: true }]);
    expect(few!.weakest).toBe(1);
    expect(many!.weakest).toBe(0);
  });
});

describe('figure', () => {
  it('bands a percentile and leaves a missing value out', () => {
    expect(figure(0.5, 'x', 'per 90', { percentile: 91 })).toMatchObject({ band: 'excellent' });
    expect(figure(0.5, 'x')).not.toHaveProperty('percentile');
    expect(figure(null, 'x')).toBeNull();
    expect(shownName({ name: "N''Golo Kanté" })).toBe("N'Golo Kanté");
  });
});
