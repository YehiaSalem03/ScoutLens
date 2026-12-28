import { describe, expect, it } from 'vitest';
import { CoercionStats } from '../coerce.ts';
import { loadRawFixtureMatch } from '../test-support.ts';
import { standardiseStatsBomb } from './statsbomb.ts';
import { periodTimings } from './statsbomb-minutes.ts';

const A1 = standardiseStatsBomb(loadRawFixtureMatch('a', 9000001), '9001_1');
const A2 = standardiseStatsBomb(loadRawFixtureMatch('a', 9000002), '9001_1');
const pm = (d: typeof A1, id: number) => d.playerMatches.find((p) => p.player_id === id);

describe('match info', () => {
  it('maps teams, score, stage, date and the re-ingest stamp', () => {
    expect(A1.match).toMatchObject({
      matchId: 9000001,
      compSeason: '9001_1',
      matchDate: '2099-08-10',
      stage: 'Regular Season',
      homeTeamId: 901,
      awayTeamId: 902,
      homeScore: 2,
      awayScore: 1,
      lastUpdated: '2099-09-01T12:00:00.000000',
      matchWeek: 1,
    });
    expect(A2.match.matchWeek).toBe(2);
  });
});

describe('cards', () => {
  const booked = (d: typeof A1) =>
    d.events.filter((e) => e.card).map((e) => [e.type, e.team_id, e.period, e.card]);
  it('reads the card from a foul committed or bad behaviour, and nothing else', () => {
    expect(booked(A1)).toEqual([
      ['Foul Committed', 901, 1, 'Yellow Card'],
      ['Foul Committed', 901, 2, 'Second Yellow'],
      ['Bad Behaviour', 902, 2, 'Red Card'],
    ]);
  });
  it('leaves card NULL on a foul without a booking', () => {
    const fouls = A1.events.filter((e) => e.type === 'Foul Committed');
    expect(fouls).toHaveLength(3);
    expect(fouls.filter((e) => e.card === null)).toHaveLength(1);
  });
});

describe('absent fields (coerce rules)', () => {
  const passes = A1.events.filter((e) => e.type === 'Pass');
  it('an absent pass outcome is Complete; failures carry their outcome', () => {
    expect(passes.every((p) => p.outcome !== null)).toBe(true);
    expect(passes.filter((p) => p.outcome === 'Incomplete')).toHaveLength(8);
    expect(passes.filter((p) => p.outcome === 'Complete')).toHaveLength(passes.length - 8);
  });
  it('an absent body_part is NULL, not a default foot', () => {
    expect(passes.filter((p) => p.body_part === null)).toHaveLength(8);
    expect(passes.filter((p) => p.body_part === 'Right Foot').length).toBeGreaterThan(30);
  });
  it('under_pressure is true only where present', () => {
    expect(passes.filter((p) => p.under_pressure)).toHaveLength(16);
    expect(A1.events.filter((e) => e.type === 'Carry').some((c) => c.under_pressure)).toBe(false);
  });
  it('records NULL rates for the coerced fields', () => {
    const stats = new CoercionStats();
    standardiseStatsBomb(loadRawFixtureMatch('a', 9000001), '9001_1', stats);
    const rate = stats.report().find((r) => r.field === 'pass.body_part');
    expect(rate).toMatchObject({ total: 49, nulls: 8 });
  });
});

describe('coordinates', () => {
  it('keeps the acting team frame and the opponent presses in its own frame (flip needed to compare)', () => {
    // Away pass at (18, 12) is pressed by the home team at (102, 68): the same spot, two frames.
    const press = A1.events.find(
      (e) => e.type === 'Pressure' && e.team_id === 901 && e.x === 102 && e.y === 68,
    );
    expect(press).toBeDefined();
  });
});

describe('time axis', () => {
  it('reads real period lengths from Half End events', () => {
    const t = periodTimings(loadRawFixtureMatch('a', 9000001).events);
    expect(t.durationMs).toEqual({ 1: 2_830_000, 2: 2_920_000 });
    expect(t.endClockS).toEqual({ 1: 2830, 2: 5620 });
  });
  it('stacks periods so t_ms is elapsed play time and monotonic', () => {
    const ends = A1.events.filter((e) => e.type === 'Half End' && e.period === 2);
    expect(ends[0]?.t_ms).toBe(5_750_000);
    const ts = A1.events.map((e) => e.t_ms);
    expect([...ts].sort((a, b) => a - b)).toEqual(ts);
  });
});

describe('shots', () => {
  it('maps all 6 shots with 3 goals; period-5 and malformed shots would be excluded', () => {
    expect(A1.shots).toHaveLength(6);
    expect(A1.shots.filter((s) => s.is_goal)).toHaveLength(3);
    expect(A1.shots.every((s) => s.xg === null && s.xg_statsbomb !== null)).toBe(true);
  });
  it('derives freeze-frame features for the hand-built shot', () => {
    const s = A1.shots[0]!;
    expect(s).toMatchObject({
      x: 108,
      y: 38,
      xg_statsbomb: 0.34,
      defenders_in_cone: 2,
      is_goal: true,
      shot_type: 'Open Play',
      first_time: false,
      under_pressure: false,
    });
    expect(s.gk_off_line).toBeCloseTo(1, 10);
    expect(s.gk_distance).toBeCloseTo(Math.hypot(11, 2.2), 10);
    expect(s.key_pass_id).not.toBeNull();
    expect(s.assist_type).toBe('Regular Play');
  });
  it("keeps every player of the first shot's freeze frame, in the shooter's frame", () => {
    const s = A1.shots[0]!;
    const frame = A1.shotPlayers!.filter((p) => p.event_id === s.event_id);
    const row = { event_id: s.event_id, match_id: 9000001 };
    const defender = { ...row, player_id: 90204, is_teammate: false, is_keeper: false };
    expect(frame).toEqual([
      { ...row, player_id: 90201, x: 119, y: 40.2, is_teammate: false, is_keeper: true },
      { ...defender, x: 115, y: 39.5 },
      { ...defender, x: 112, y: 39 },
      { ...defender, x: 110, y: 30 },
      { ...row, player_id: 90104, x: 100, y: 38, is_teammate: true, is_keeper: false },
    ]);
  });
  it('writes no players for a shot without a freeze frame', () => {
    const raw = loadRawFixtureMatch('a', 9000001);
    const id = A1.shots[0]!.event_id;
    delete (raw.events.find((e) => e['id'] === id)!['shot'] as Record<string, unknown>)[
      'freeze_frame'
    ];
    const d = standardiseStatsBomb(raw, '9001_1');
    expect(d.shots).toHaveLength(6);
    expect(d.shotPlayers!.filter((p) => p.event_id === id)).toEqual([]);
    expect(d.shotPlayers).toHaveLength(A1.shotPlayers!.length - 5);
  });
  it('flags penalties, first-time and under-pressure shots, and headers', () => {
    const second = A1.shots.find((s) => s.minute === 30);
    const pen = A1.shots.find((s) => s.is_penalty);
    const header = A1.shots.find((s) => s.body_part === 'Head');
    expect(A1.shots.filter((s) => s.is_penalty)).toHaveLength(1);
    expect(second).toMatchObject({
      under_pressure: true,
      first_time: true,
      outcome: 'Saved',
      body_part: 'Left Foot',
    });
    expect(pen).toMatchObject({
      is_penalty: true,
      shot_type: 'Penalty',
      key_pass_id: null,
      assist_type: null,
      xg_statsbomb: 0.78,
    });
    expect(header).toMatchObject({ body_part: 'Head', outcome: 'Off T', is_goal: false });
  });
  it('keeps own goals out of shots but in events, and the score includes them', () => {
    expect(A2.shots).toHaveLength(4);
    expect(A2.shots.filter((s) => s.is_goal)).toHaveLength(1);
    expect(A2.events.filter((e) => e.type === 'Own Goal For')).toMatchObject([{ team_id: 901 }]);
    expect(A2.events.filter((e) => e.type === 'Own Goal Against')).toMatchObject([
      { team_id: 902 },
    ]);
    expect(A2.match).toMatchObject({ homeScore: 0, awayScore: 2 });
  });
});

describe('minutes from positions (full match 95.83, stoppage and substitutions)', () => {
  it('full-match players get real elapsed time', () => {
    expect(pm(A1, 90101)?.minutes).toBeCloseTo(5750 / 60, 6);
  });
  it('a period-2 substitute-off and his replacement', () => {
    expect(pm(A1, 90108)?.minutes).toBeCloseTo(3750 / 60, 6);
    expect(pm(A1, 90112)).toMatchObject({ started: false });
    expect(pm(A1, 90112)?.minutes).toBeCloseTo(2000 / 60, 6);
  });
  it('a first-half stoppage substitution (46:30) counts the extra minutes', () => {
    expect(pm(A1, 90109)?.minutes).toBeCloseTo(46.5, 6);
    expect(pm(A1, 90113)?.minutes).toBeCloseTo(2960 / 60, 6);
  });
  it('the away team has its own substitution timeline', () => {
    expect(pm(A1, 90210)?.minutes).toBeCloseTo(4630 / 60, 6);
    expect(pm(A1, 90213)?.minutes).toBeCloseTo(1120 / 60, 6);
  });
  it('an unused substitute has no player_match row but is still a player', () => {
    expect(pm(A1, 90114)).toBeUndefined();
    expect(A1.players.some((p) => p.player_id === 90114)).toBe(true);
  });
  it('records starters', () => {
    expect(pm(A1, 90101)?.started).toBe(true);
  });
});

describe('position group = mode by minutes', () => {
  it('a right back who moved to centre back after 30 minutes is a CB for the match', () => {
    const spells = A1.spells.filter((s) => s.player_id === 90102);
    expect(spells.map((s) => [s.position_group, Math.round(s.minutes * 100) / 100])).toEqual([
      ['FB', 30],
      ['CB', 65.83],
    ]);
    expect(pm(A1, 90102)?.position_group).toBe('CB');
    expect(pm(A1, 90101)?.position_group).toBe('GK');
  });
});

describe('formation and start position', () => {
  it("stores each side's announced formation as digits", () => {
    expect(A1.formations).toEqual([
      { match_id: 9000001, team_id: 901, formation: '433' },
      { match_id: 9000001, team_id: 902, formation: '433' },
    ]);
  });
  it('a starter keeps his Starting XI position even after moving; a substitute has none', () => {
    expect(pm(A1, 90102)?.start_position).toBe('Right Back');
    expect(pm(A1, 90101)?.start_position).toBe('Goalkeeper');
    const subs = A1.playerMatches.filter((p) => !p.started);
    expect(subs.length).toBeGreaterThan(0);
    expect(subs.every((p) => p.start_position === null)).toBe(true);
  });
});

describe('substitutions', () => {
  it('maps off/on players with elapsed time', () => {
    const subs = A1.substitutions.filter((s) => s.team_id === 901);
    expect(subs).toContainEqual({
      match_id: 9000001,
      team_id: 901,
      t_ms: 3_750_000,
      minute: 60,
      player_off: 90108,
      player_on: 90112,
    });
    expect(A1.substitutions).toHaveLength(3);
  });
});

describe('text', () => {
  it('keeps non-ASCII names intact (UTF-8, trap 3)', () => {
    expect(A1.players.find((p) => p.player_id === 90101)).toMatchObject({
      name: 'Ñandú Synthetic901x1',
      nickname: 'Synth 1',
    });
    expect(A1.players.find((p) => p.player_id === 90102)?.nickname).toBeNull();
  });
});

describe('kept subtype fields', () => {
  const passes = A1.events.filter((e) => e.type === 'Pass');
  const filler = passes.filter((p) => p.pass_height !== null);

  it('keeps pass type, height, technique and the cross, cut-back and switch flags', () => {
    expect(passes.every((p) => p.pass_height !== null)).toBe(true);
    expect(filler.filter((p) => p.pass_height === 'High Pass').length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_type === 'Free Kick').length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_type === 'Corner').length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_technique === 'Through Ball').length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_cross === true).length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_cut_back === true).length).toBeGreaterThan(0);
    expect(passes.filter((p) => p.pass_switch === true).length).toBeGreaterThan(0);
  });

  it('a present-only-when-true flag is false on a pass and NULL on every other event', () => {
    expect(passes.every((p) => p.pass_cross === true || p.pass_cross === false)).toBe(true);
    const nonPass = A1.events.filter((e) => e.type !== 'Pass');
    expect(nonPass.every((e) => e.pass_cross === null && e.pass_type === null)).toBe(true);
  });

  it('keeps the duel type (tackle or aerial lost) and the goalkeeper action type', () => {
    const duels = A1.events.filter((e) => e.type === 'Duel');
    expect(duels.filter((d) => d.duel_type === 'Tackle').every((d) => d.outcome === 'Won')).toBe(
      true,
    );
    expect(
      duels.filter((d) => d.duel_type === 'Aerial Lost').every((d) => d.outcome === null),
    ).toBe(true);
    expect(duels.filter((d) => d.duel_type === 'Tackle')).toHaveLength(4);
    expect(duels.filter((d) => d.duel_type === 'Aerial Lost')).toHaveLength(4);
    const gk = A1.events.filter((e) => e.type === 'Goal Keeper');
    expect(gk.length).toBeGreaterThan(0);
    expect(gk.every((e) => e.gk_type === 'Collected')).toBe(true);
  });

  it('keeps aerial_won: true on the flagged clearance, false on other carriers, NULL elsewhere', () => {
    const won = A1.events.filter((e) => e.aerial_won === true);
    // One headed clearance per period and side, the other side of the four Aerial Lost duels.
    expect(won).toHaveLength(4);
    expect(won.every((e) => e.type === 'Clearance')).toBe(true);
    const carriers = new Set(['Pass', 'Clearance', 'Miscontrol', 'Shot']);
    const others = A1.events.filter((e) => !carriers.has(e.type));
    expect(others.every((e) => e.aerial_won === null)).toBe(true);
    expect(passes.every((p) => p.aerial_won === false)).toBe(true);
  });

  it('keeps counterpress as a flag that is false when absent', () => {
    const flagged = A1.events.filter((e) => e.counterpress === true);
    // Every fourth pressure in the generator is a counterpress.
    expect(flagged).toHaveLength(12);
    expect(flagged.every((e) => e.type === 'Pressure')).toBe(true);
    expect(A1.events.filter((e) => e.counterpress === false)).toHaveLength(A1.events.length - 12);
  });

  it('keeps the possession team on every event', () => {
    expect(
      A1.events.every((e) => e.possession_team_id === 901 || e.possession_team_id === 902),
    ).toBe(true);
  });

  it('keeps the shot end height, NULL for a 2D end location', () => {
    const blocked = A1.shots.filter((s) => s.outcome === 'Blocked');
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.every((s) => s.end_z === null)).toBe(true);
    const onTarget = A1.shots.filter((s) => s.outcome !== 'Blocked');
    expect(onTarget.every((s) => s.end_z === 1.1)).toBe(true);
    // The end y is kept for every shot with an end location, and the v2 flags are false unless StatsBomb sets them.
    expect(onTarget.every((s) => typeof s.end_y === 'number')).toBe(true);
    expect(blocked.every((s) => s.end_y !== null)).toBe(true);
    expect(
      A1.shots.every(
        (s) => s.one_on_one === false && s.follows_dribble === false && s.deflected === false,
      ),
    ).toBe(true);
    // A pass or carry end is 2D; its x and y are still kept.
    expect(passes.some((p) => p.end_x !== null)).toBe(true);
  });
});
