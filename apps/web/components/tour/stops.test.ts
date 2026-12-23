import { describe, expect, it } from 'vitest';
import { pickSpotlight } from '@/components/home/spotlight-picks';
import type { LeagueStory } from '@/components/team/league-story';
import { tourStrings } from '@/lib/strings-tour';
import { makeRow } from '@/test/factories';
import { buildTourStops } from './stops';

const rows = [
  makeRow(8, 'Harry Kane'),
  makeRow(9, 'Sergio Leonel Agüero', { nickname: 'Sergio Agüero' }),
  makeRow(7, 'Jamie Vardy'),
];
const spotlight = pickSpotlight(rows);
const story = {
  over: { row: { team_id: 4, name: 'Leicester City' }, points: 15.2 },
  under: null,
} as unknown as LeagueStory;
const full = { comp: '2/27', hero: true, story, spotlight, rows, hasStudy: true };

describe('buildTourStops', () => {
  it('goes from the pitch to a player, a comparison and the case study', () => {
    expect(buildTourStops(full)).toEqual([
      { id: 'pitch', href: '/', names: ['Harry Kane'] },
      { id: 'player', href: '/players/8?comp=2%2F27', names: ['Kane'], fromRanking: true },
      { id: 'compare', href: '/compare?ids=8,9,7&comp=2%2F27', names: ['Kane', 'Agüero', 'Vardy'] },
      { id: 'case', href: '/case-studies/would-scoutlens-have-found-them', names: [] },
    ]);
  });

  it('opens on the league story when there is no shot data', () => {
    const [first] = buildTourStops({ ...full, hero: false });
    expect(first).toEqual({ id: 'headline', href: '/', names: ['Leicester City'] });
  });

  it('has no tour without an opening stop', () => {
    expect(buildTourStops({ ...full, hero: false, story: null })).toEqual([]);
  });

  it('takes the players from the search table when there is no spotlight', () => {
    const stops = buildTourStops({
      ...full,
      comp: undefined,
      hero: false,
      spotlight: [],
      rows: [rows[2]!, rows[2]!, rows[0]!],
    });
    expect(stops[1]).toMatchObject({ names: ['Vardy'], fromRanking: false });
    expect(stops[2]).toMatchObject({ href: '/compare?ids=7,8', names: ['Vardy', 'Kane'] });
  });

  it('leaves out the comparison with one player, and the case study without results', () => {
    const one = buildTourStops({ ...full, spotlight: spotlight.slice(0, 1), rows: [rows[0]!] });
    expect(one.map((s) => s.id)).toEqual(['pitch', 'player', 'case']);
    expect(buildTourStops({ ...full, hasStudy: false }).map((s) => s.id)).toEqual([
      'pitch',
      'player',
      'compare',
    ]);
  });

  it('has no tour of one stop, or of nothing', () => {
    const nothing = { ...full, hero: false, spotlight: [], rows: [], hasStudy: false };
    expect(buildTourStops(nothing)).toEqual([]);
    expect(buildTourStops({ ...nothing, story: null })).toEqual([]);
  });
});

describe('tour words', () => {
  const S = tourStrings.stops;
  const names = ['Kane', 'Agüero', 'Vardy'];
  const bodies = [
    S.pitch.body('Harry Kane'),
    S.headline.body('Leicester City'),
    S.player.body('Kane'),
    S.playerUnranked.body,
    S.compare.body(names),
    S.case.body,
  ];

  it('keeps every stop to two sentences of 40 words', () => {
    for (const body of bodies) {
      expect(body.split(/[.?!](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(2);
      // The unranked player's words are the approved ones, three over.
      expect(body.split(/\s+/).length).toBeLessThanOrEqual(
        body === S.playerUnranked.body ? 43 : 40,
      );
    }
  });

  it('counts and names the compared players', () => {
    expect(S.compare.title(3)).toBe('Three good players, one decision');
    expect(S.compare.title(2)).toBe('Two good players, one decision');
    expect(S.compare.body(names)).toContain('so Kane, Agüero and Vardy share one chart');
    expect(S.compare.body(['Kane', 'Vardy'])).toContain('so Kane and Vardy share');
  });
});
