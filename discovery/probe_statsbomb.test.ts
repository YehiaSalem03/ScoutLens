import { describe, expect, it } from 'vitest';
import { censusEvents, censusLineups, parseArgs, summariseMatches } from './probe_statsbomb.ts';

describe('parseArgs', () => {
  it('defaults to the dev scope and ignores a forwarded bare --', () => {
    const a = parseArgs(['--', '--comps', '2/27', '--summary-only']);
    expect(a.comps).toEqual(['2/27']);
    expect(a.summaryOnly).toBe(true);
  });
  it('rejects a malformed comp-season', () => {
    expect(() => parseArgs(['--comps', '2-27'])).toThrow(/cid\/sid/);
  });
});

describe('summariseMatches', () => {
  it('counts teams, null data_version and the two-thirds rule', () => {
    const m = (h: number, a: number, dv: string | null) => ({
      home_team: { home_team_id: h },
      away_team: { away_team_id: a },
      metadata: dv ? { data_version: dv } : {},
      match_status: 'available',
      match_status_360: 'scheduled',
      last_updated: 'x',
      match_date: '2016-01-01',
    });
    const s = summariseMatches('t', [
      m(1, 2, '1.1.0'),
      m(1, 3, null),
      m(1, 2, '1.1.0'),
      m(4, 1, '1.1.0'),
    ]);
    expect(s.teams).toBe(4);
    expect(s.nullDataVersion).toBe(1);
    expect(s.maxMatchesForOneTeam).toBe(4);
    // team 1 has 4, team 2 has 2 (>= 2.67? no), 3 and 4 have 1
    expect(s.teamsWithTwoThirdsOfMax).toBe(1);
    expect(s.matchStatus360).toEqual({ scheduled: 4 });
  });
});

describe('censusEvents', () => {
  it('treats absent keys as absent, never as false', () => {
    const c = censusEvents([
      { type: { name: 'Pass' }, location: [10, 20], pass: { body_part: { name: 'Right Foot' } } },
      {
        type: { name: 'Pass' },
        location: [119, 79],
        pass: { outcome: { name: 'Incomplete' } },
        under_pressure: true,
      },
      { type: { name: 'Shot' }, shot: { statsbomb_xg: 0.1, freeze_frame: [] } },
    ]);
    expect(c.passes).toBe(2);
    expect(c.passesWithBodyPart).toBe(1);
    expect(c.passesWithOutcome).toBe(1);
    expect(c.eventsWithUnderPressureKey).toBe(1);
    expect(c.shots).toBe(1);
    expect(c.shotsWithStatsbombXg).toBe(1);
    expect(c.maxX).toBe(119);
    expect(c.maxY).toBe(79);
  });
});

describe('censusLineups', () => {
  it('lists player keys and flags any birth date field', () => {
    const l = censusLineups([
      {
        lineup: [
          { player_id: 1, positions: [{}], cards: [] },
          { player_id: 2, positions: [], cards: [{}] },
        ],
      },
    ]);
    expect(l.players).toBe(2);
    expect(l.playerKeys).toEqual(['cards', 'player_id', 'positions']);
    expect(l.withBirthDate).toBe(0);
    expect(l.withPositions).toBe(1);
    expect(l.withCards).toBe(1);
  });
});
