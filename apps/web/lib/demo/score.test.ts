import { describe, expect, it } from 'vitest';
import { fanAnswers, fanPoints, fanScore, OUT_OF } from './score';

const volley = (guess: number) => fanPoints({ volley: { guess, xg: 40 } }).volley;
const titles = (guess: number) => fanPoints({ titles: { guess, titles: 300 } }).seasons;

describe('fanScore', () => {
  it('is nothing with nothing answered and 10 with all of it right', () => {
    expect(fanScore({})).toBe(0);
    expect(
      fanScore({
        quickest: true,
        volley: { guess: 4, xg: 4 },
        race: { pick: 23, truth: 23 },
        titles: { guess: 90, titles: 90 },
      }),
    ).toBe(OUT_OF);
  });

  it('gives the two picks 2 points or none', () => {
    expect(fanPoints({ quickest: false, race: { pick: 28, truth: 23 } })).toEqual({
      fastest: 0,
      volley: 0,
      race: 0,
      seasons: 0,
    });
    expect(fanScore({ quickest: true })).toBe(2);
    expect(fanScore({ race: { pick: 23, truth: 23 } })).toBe(2);
  });

  it('scores the volley by how close the guess came, either side', () => {
    expect([40, 45, 35, 46, 55, 56, 70, 71, 0].map(volley)).toEqual([3, 3, 3, 2, 2, 1, 1, 0, 0]);
  });

  it('scores the titles guess by how close it came', () => {
    expect([300, 330, 269, 400, 401, 550, 551].map(titles)).toEqual([3, 3, 2, 2, 1, 1, 0]);
  });
});

describe('fanAnswers', () => {
  const script = {
    stops: [
      {
        id: 'champions',
        href: '/teams/1',
        target: 'team-season',
        act: 'finish' as const,
        seconds: 30,
        facts: { xg: 4, topForGood: 23, titles: 90 },
      },
    ],
    strikers: [
      { key: 'A' as const, playerId: 1, name: 'Slow', percentile: 40, runs: 30 },
      { key: 'B' as const, playerId: 2, name: 'Quick', percentile: 98, runs: 30 },
    ],
  };

  it('sets each pick against the route’s own figure', () => {
    expect(fanAnswers(script, { striker: 'B', volley: 6, race: 28, titles: 100 })).toEqual({
      quickest: true,
      volley: { guess: 6, xg: 4 },
      race: { pick: 28, truth: 23 },
      titles: { guess: 100, titles: 90 },
    });
  });

  it('leaves out what was not answered', () => {
    expect(fanAnswers(script, {})).toEqual({});
  });
});
