import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@/lib/api';
import { buildHero, formatCardDate, HERO_PASS_CAP } from './hero-data';

const LEI = 4;

function match(id: number, week: number, homeId: number, awayId: number): MatchSummary {
  return {
    match_id: id,
    comp_season: '2/27',
    match_date: '2015-10-24T15:00:00.000',
    stage: null,
    match_week: week,
    home: { team_id: homeId, name: homeId === LEI ? 'Leicester City' : 'Crystal Palace' },
    away: { team_id: awayId, name: awayId === LEI ? 'Leicester City' : 'Crystal Palace' },
    home_score: 1,
    away_score: 0,
  } as MatchSummary;
}

const MATCHES = [match(100, 10, LEI, 9), match(200, 22, 9, LEI)];

function shot(over: Record<string, unknown>) {
  return { x: 108, y: 40, minute: 10, outcome: 'Saved', xg: 0.1, ...over };
}

describe('buildHero shots', () => {
  const rows = [
    shot({ event_id: 'c', minute: 70, xg: 0.3 }),
    shot({
      event_id: 'pen',
      minute: 30,
      xg: 0.78,
      is_penalty: true,
      is_goal: true,
      outcome: 'Goal',
    }),
    shot({ event_id: 'a', minute: 5, xg: 0.2 }),
    shot({
      event_id: 'g',
      minute: 58,
      xg: 0.72,
      is_goal: true,
      outcome: 'Goal',
      match_id: 100,
      idx: 412,
    }),
  ];
  const hero = buildHero({
    shots: rows,
    passes: [],
    matches: MATCHES,
    teamId: LEI,
    playerName: 'Jamie Vardy',
  });

  it('drops penalties and orders by minute', () => {
    expect(hero.shots.map((s) => s.id)).toEqual(['a', 'g', 'c']);
  });

  it('sums goals and npxG from the rows it drew', () => {
    expect(hero.goals).toBe(1);
    expect(hero.npxg).toBeCloseTo(0.2 + 0.3 + 0.72, 10);
    expect(hero.label).toBe('Shot map: 3 non-penalty shots, 1 goal');
  });

  it('gives a goal its opponent, venue, gameweek, date and score', () => {
    const card = hero.shots.find((s) => s.id === 'g')!.card;
    expect(card.match).toMatchObject({
      matchId: 100,
      week: 10,
      date: '24 Oct 2015',
      opponent: 'Crystal Palace',
      venue: 'home',
      homeScore: 1,
      awayScore: 0,
    });
    expect(card.replayHref).toBe('/matches/100/replay?moment=412');
  });

  it('reads the away side when the player was not at home', () => {
    const h = buildHero({
      shots: [shot({ event_id: 'g', is_goal: true, outcome: 'Goal', match_id: 200, idx: 5 })],
      passes: [],
      matches: MATCHES,
      teamId: LEI,
      playerName: 'x',
    });
    expect(h.shots[0]!.card.match).toMatchObject({
      opponent: 'Crystal Palace',
      venue: 'away',
      week: 22,
    });
  });

  it('gives match null for a shot whose match is not in the list', () => {
    const h = buildHero({
      shots: [shot({ event_id: 'g', is_goal: true, outcome: 'Goal', match_id: 999, idx: 1 })],
      passes: [],
      matches: MATCHES,
      teamId: LEI,
      playerName: 'x',
    });
    expect(h.shots[0]!.card.match).toBeNull();
  });

  it('leaves the opponent out when the team id is missing', () => {
    const h = buildHero({
      shots: [shot({ event_id: 'g', is_goal: true, outcome: 'Goal', match_id: 100, idx: 1 })],
      passes: [],
      matches: MATCHES,
      teamId: null,
      playerName: 'x',
    });
    expect(h.shots[0]!.card.match).toMatchObject({
      opponent: null,
      venue: null,
      home: 'Leicester City',
    });
  });

  it('gives no replay link to a miss or to a goal without an event index', () => {
    const h = buildHero({
      shots: [
        shot({ event_id: 'm', match_id: 100, idx: 3 }),
        shot({ event_id: 'g', minute: 20, is_goal: true, outcome: 'Goal', match_id: 100 }),
      ],
      passes: [],
      matches: MATCHES,
      teamId: LEI,
      playerName: 'x',
    });
    expect(h.shots.map((s) => s.card.replayHref)).toEqual([null, null]);
  });
});

describe('buildHero passes', () => {
  const pass = (i: number, over: Record<string, unknown> = {}) => ({
    event_id: `p${i}`,
    minute: i,
    x: 40,
    y: 30,
    end_x: 70,
    end_y: 30,
    is_progressive: true,
    xt_added: i / 100,
    ...over,
  });

  it('keeps only progressive completed passes, capped at 40 by xT, in minute order', () => {
    const many = Array.from({ length: 60 }, (_, i) => pass(i + 1));
    const rows = [
      ...many,
      pass(61, { xt_added: 9, outcome: 'Incomplete' }),
      pass(62, { xt_added: 9, is_progressive: false }),
    ];
    const hero = buildHero({ shots: [], passes: rows, matches: [], teamId: null, playerName: 'x' });
    expect(hero.passes).toHaveLength(HERO_PASS_CAP);
    const minutes = hero.passes.map((p) => p.minute);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    expect(minutes[0]).toBe(21);
    expect(minutes.at(-1)).toBe(60);
  });
});

describe('formatCardDate', () => {
  it('writes a day, month and year', () => {
    expect(formatCardDate('2015-10-04')).toBe('4 Oct 2015');
  });
  it('shows an unreadable date as it came', () => {
    expect(formatCardDate('soon')).toBe('soon');
  });
});
