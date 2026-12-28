/**
 * Understat adapter tests. Every page here is SYNTHETIC: built in Understat's
 * embedding format from invented teams, players and numbers, never copied from the
 * site (the terms are unverified, docs/DATA_LICENCES.md).
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CompSeasonSpec } from '../../config/scopes.ts';
import { TransportError } from '../transport.ts';
import type { Transport } from '../transport.ts';
import {
  UNDERSTAT_ENV_FLAG,
  UnderstatDisabledError,
  UnderstatFormatError,
  UnderstatProvider,
  createUnderstatProvider,
  decodeEmbedded,
  extractEmbedded,
} from './understat.ts';

const ON = { [UNDERSTAT_ENV_FLAG]: '1' };

const SPEC: CompSeasonSpec = {
  competitionId: 2,
  seasonId: 27,
  kind: 'league',
  label: 'Synthetic League',
  expectedMatches: 2,
  provenance: 'test',
};

/** Encodes JSON the way the pages embed it: every non-alphanumeric byte as \xNN. */
function embed(name: string, value: unknown): string {
  const text = JSON.stringify(value).replace(
    /[^A-Za-z0-9]/g,
    (c) => `\\x${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
  return `<script>var ${name} = JSON.parse('${text}');</script>`;
}

const MATCH_ROWS = [
  {
    id: '5001',
    isResult: true,
    h: { id: '11', title: 'Alpha FC', short_title: 'ALP' },
    a: { id: '12', title: "Beta O'Neil", short_title: 'BET' },
    goals: { h: '2', a: '0' },
    xG: { h: '1.80', a: '0.40' },
    datetime: '2099-08-08 16:00:00',
  },
  {
    id: '5002',
    isResult: true,
    h: { id: '12', title: "Beta O'Neil", short_title: 'BET' },
    a: { id: '11', title: 'Alpha FC', short_title: 'ALP' },
    goals: { h: '1', a: '1' },
    xG: { h: '1.00', a: '1.10' },
    datetime: '2099-08-15 16:00:00',
  },
  {
    id: '5003',
    isResult: false,
    h: { id: '11', title: 'Alpha FC', short_title: 'ALP' },
    a: { id: '12', title: "Beta O'Neil", short_title: 'BET' },
    goals: {},
    xG: {},
    datetime: '2099-12-01 16:00:00',
  },
];

const shot = (over: Record<string, unknown>) => ({
  id: '1',
  minute: '10',
  result: 'SavedShot',
  X: '0.9',
  Y: '0.5',
  xG: '0.10',
  player: 'Pat Synthetic',
  player_id: '101',
  situation: 'OpenPlay',
  shotType: 'RightFoot',
  match_id: '5001',
  ...over,
});

const SHOTS_5001 = {
  h: [
    shot({
      id: '9',
      minute: '67',
      result: 'Goal',
      xG: '0.76',
      situation: 'Penalty',
      X: '0.885',
      Y: '0.5',
    }),
    shot({
      id: '3',
      minute: '12',
      result: 'MissedShots',
      shotType: 'Head',
      X: '0.95',
      Y: '0.25',
      xG: '0.05',
    }),
    shot({ id: '4', minute: '30', result: 'OwnGoal', player_id: '102', xG: '0' }),
  ],
  a: [
    shot({
      id: '5',
      minute: '45',
      result: 'BlockedShot',
      player: 'Quinn Synthetic',
      player_id: '201',
      shotType: 'LeftFoot',
      situation: 'FromCorner',
      xG: '0.04',
      X: '0.8',
      Y: '0.4',
    }),
  ],
};

const rosterRow = (over: Record<string, unknown>) => ({
  id: '1',
  player: 'Pat Synthetic',
  player_id: '101',
  position: 'FW',
  time: '90',
  ...over,
});

const ROSTERS_5001 = {
  h: {
    '1': rosterRow({}),
    '2': rosterRow({ id: '2', player: 'Gus Keeper', player_id: '103', position: 'GK' }),
    '3': rosterRow({ id: '3', player: 'Sam Sub', player_id: '104', position: 'Sub', time: '25' }),
    '4': rosterRow({ id: '4', player: 'Una Unused', player_id: '105', position: 'Sub', time: '0' }),
  },
  a: {
    '5': rosterRow({
      id: '5',
      player: 'Quinn Synthetic',
      player_id: '201',
      position: 'AML',
      time: '80',
    }),
    '6': rosterRow({ id: '6', player: 'Rae Back', player_id: '202', position: 'DR', time: '90' }),
  },
};

const LEAGUE_HTML = `<html>${embed('teamsData', {})}${embed('datesData', MATCH_ROWS)}</html>`;
const matchHtml = (shots: unknown, rosters: unknown) =>
  `<html>${embed('shotsData', shots)}${embed('match_info', {})}${embed('rostersData', rosters)}</html>`;

class FakeTransport implements Transport {
  readonly reads: string[] = [];
  readonly pages = new Map<string, string>();
  async getText(path: string): Promise<string> {
    this.reads.push(path);
    const page = this.pages.get(path);
    if (page === undefined) throw new TransportError(`GET ${path} -> 404`, 404, false);
    return page;
  }
}

function fakeSite(): FakeTransport {
  const t = new FakeTransport();
  t.pages.set('league/EPL/2015', LEAGUE_HTML);
  t.pages.set('match/5001', matchHtml(SHOTS_5001, ROSTERS_5001));
  t.pages.set('match/5002', matchHtml({ h: [], a: [] }, { h: {}, a: {} }));
  return t;
}

let rawDir = '';
beforeEach(async () => {
  rawDir = await mkdtemp(join(tmpdir(), 'scoutlens-understat-'));
});
afterEach(async () => {
  await rm(rawDir, { recursive: true, force: true });
});

describe('the off-by-default guard', () => {
  it('refuses to construct unless UNDERSTAT_ENABLED is exactly "1"', () => {
    const transport = new FakeTransport();
    for (const env of [
      {},
      { [UNDERSTAT_ENV_FLAG]: '0' },
      { [UNDERSTAT_ENV_FLAG]: 'true' },
      { [UNDERSTAT_ENV_FLAG]: '' },
    ]) {
      expect(() => new UnderstatProvider({ transport, rawDir, env })).toThrow(
        UnderstatDisabledError,
      );
    }
    expect(() => new UnderstatProvider({ transport, rawDir, env: ON })).not.toThrow();
  });

  it('the factory is guarded too, before any network object is used', () => {
    expect(() => createUnderstatProvider(rawDir, { env: {} })).toThrow(UnderstatDisabledError);
  });

  it('the error names the flag and the reason', () => {
    expect(new UnderstatDisabledError().message).toMatch(/UNDERSTAT_ENABLED=1.*public demo/s);
  });
});

describe('embedded JSON decoding', () => {
  it('decodes \\xNN escapes before JSON.parse, so an escaped backslash and quote survive', () => {
    expect(decodeEmbedded(String.raw`\x7B\x22a\x22\x3A\x22it\x27s\x22\x7D`)).toBe(`{"a":"it's"}`);
    const html = embed('x', { name: 'a "quoted" \\ backé' });
    expect(extractEmbedded(html, 'x')).toEqual({ name: 'a "quoted" \\ backé' });
  });

  it('fails loudly when the block is missing or not JSON', () => {
    expect(() => extractEmbedded('<html></html>', 'datesData')).toThrow(UnderstatFormatError);
    expect(() => extractEmbedded("var datesData = JSON.parse('\\x7B');", 'datesData')).toThrow(
      /not valid JSON/,
    );
  });
});

describe('UnderstatProvider', () => {
  it('lists only played matches, mapped from the competition table', async () => {
    const p = new UnderstatProvider({ transport: fakeSite(), rawDir, env: ON });
    const refs = await p.listMatches(SPEC);
    expect(refs.map((r) => r.matchId)).toEqual([5001, 5002]);
    expect(refs[0]).toMatchObject({ compSeason: '2_27', lastUpdated: '2099-08-08 16:00:00' });
    expect(await p.competitionNames(SPEC)).toEqual({
      competitionName: 'Synthetic League',
      seasonName: '2015/2016',
    });
    const unmapped = { ...SPEC, competitionId: 55, seasonId: 282 };
    expect(await p.competitionNames(unmapped)).toBeNull();
    expect(await p.listMatches(unmapped)).toEqual([]);
  });

  it('maps shots into the standardised shapes (coordinates, outcomes, absence stays NULL)', async () => {
    const p = new UnderstatProvider({ transport: fakeSite(), rawDir, env: ON });
    const [ref] = await p.listMatches(SPEC);
    expect(await p.fetchMatch(ref!)).toBe('fetched');
    const data = await p.loadMatch(ref!);

    expect(data.match).toMatchObject({
      matchId: 5001,
      matchDate: '2099-08-08',
      homeTeamId: 11,
      awayTeamId: 12,
      homeTeamName: 'Alpha FC',
      awayTeamName: "Beta O'Neil",
      homeScore: 2,
      awayScore: 0,
    });

    // Sorted by minute; the own goal is not a shot by its listed player.
    expect(data.shots.map((s) => s.event_id)).toEqual(['us-3', 'us-5', 'us-9']);
    expect(data.events.map((e) => e.idx)).toEqual([1, 2, 3]);

    const pen = data.shots.find((s) => s.event_id === 'us-9')!;
    expect(pen).toMatchObject({
      team_id: 11,
      player_id: 101,
      outcome: 'Goal',
      is_goal: true,
      is_penalty: true,
      shot_type: 'Penalty',
      body_part: 'Right Foot',
      xg_statsbomb: 0.76,
      // Our own model needs a freeze frame Understat does not have.
      xg: null,
      defenders_in_cone: null,
      gk_distance: null,
      technique: null,
    });
    expect(pen.x).toBeCloseTo(106.2, 9);
    expect(pen.y).toBeCloseTo(40, 9);

    const head = data.shots.find((s) => s.event_id === 'us-3')!;
    expect(head).toMatchObject({
      outcome: 'Off T',
      body_part: 'Head',
      is_goal: false,
      is_penalty: false,
    });
    expect(head.y).toBeCloseTo(20, 9);

    const corner = data.shots.find((s) => s.event_id === 'us-5')!;
    expect(corner).toMatchObject({
      team_id: 12,
      outcome: 'Blocked',
      shot_type: 'Corner',
      body_part: 'Left Foot',
    });

    const ev = data.events.find((e) => e.event_id === 'us-9')!;
    expect(ev).toMatchObject({
      type: 'Shot',
      period: 2,
      minute: 67,
      t_ms: 67 * 60_000,
      possession: null,
    });
    expect(data.events.find((e) => e.event_id === 'us-3')!.period).toBe(1);
    expect(data.substitutions).toEqual([]);
  });

  it('maps rosters to minutes, starters and position groups; an unused sub has no spell', async () => {
    const p = new UnderstatProvider({ transport: fakeSite(), rawDir, env: ON });
    const [ref] = await p.listMatches(SPEC);
    await p.fetchMatch(ref!);
    const data = await p.loadMatch(ref!);

    const byId = new Map(data.playerMatches.map((m) => [m.player_id, m]));
    expect(byId.get(101)).toMatchObject({
      team_id: 11,
      minutes: 90,
      started: true,
      position_group: 'ST',
    });
    expect(byId.get(103)).toMatchObject({ started: true, position_group: 'GK' });
    expect(byId.get(104)).toMatchObject({ minutes: 25, started: false, position_group: null });
    expect(byId.get(201)).toMatchObject({ team_id: 12, minutes: 80, position_group: 'AM_W' });
    expect(byId.get(202)).toMatchObject({ position_group: 'FB' });

    expect(data.spells.map((s) => s.player_id).sort()).toEqual([101, 103, 201, 202]);
    expect(data.players.find((pl) => pl.player_id === 201)).toEqual({
      player_id: 201,
      name: 'Quinn Synthetic',
      nickname: null,
      country: null,
    });
  });

  it('is idempotent by match id + kick-off stamp, and re-fetches when the stamp changes', async () => {
    const t = fakeSite();
    const p = new UnderstatProvider({ transport: t, rawDir, env: ON });
    const refs = await p.listMatches(SPEC);
    for (const r of refs) await p.fetchMatch(r);
    await p.flush();
    const matchReads = () => t.reads.filter((r) => r.startsWith('match/')).length;
    expect(matchReads()).toBe(2);

    const again = new UnderstatProvider({ transport: t, rawDir, env: ON });
    for (const r of refs) {
      expect(await again.isCached(r)).toBe(true);
      expect(await again.fetchMatch(r)).toBe('cached');
    }
    expect(matchReads()).toBe(2);

    const moved = { ...refs[0]!, lastUpdated: '2099-09-01 12:00:00' };
    expect(await again.isCached(moved)).toBe(false);
    expect(await again.fetchMatch(moved)).toBe('fetched');
    expect(matchReads()).toBe(3);
  });

  it('works offline from the cache and refuses to fetch what is missing', async () => {
    const online = new UnderstatProvider({ transport: fakeSite(), rawDir, env: ON });
    const refs = await online.listMatches(SPEC);
    await online.fetchMatch(refs[0]!);
    await online.flush();

    const silent = new FakeTransport();
    const offline = new UnderstatProvider({ transport: silent, rawDir, offline: true, env: ON });
    expect((await offline.listMatches(SPEC)).map((r) => r.matchId)).toEqual([5001, 5002]);
    expect((await offline.loadMatch(refs[0]!)).shots).toHaveLength(3);
    await expect(offline.fetchMatch(refs[1]!)).rejects.toThrow(/offline/);
    expect(silent.reads).toEqual([]);
  });

  it('does not cache a match page whose format changed', async () => {
    const t = fakeSite();
    t.pages.set('match/5001', '<html>redesigned page</html>');
    const p = new UnderstatProvider({ transport: t, rawDir, env: ON });
    const [ref] = await p.listMatches(SPEC);
    await expect(p.fetchMatch(ref!)).rejects.toThrow(UnderstatFormatError);
    expect(await p.isCached(ref!)).toBe(false);
  });
});
