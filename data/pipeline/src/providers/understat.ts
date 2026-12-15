/**
 * Understat provider: an OPTIONAL, LOCAL-ONLY adapter behind `DataProvider` (PLAN D17).
 *
 * Design position: Understat has no published terms and no API (its `robots.txt`
 * returns an error page), so "unverified" is treated as "do not redistribute". This
 * adapter therefore (1) refuses to construct unless UNDERSTAT_ENABLED=1, so no
 * compose file, CI job or public deploy can reach it by accident, (2) never ships a
 * fixture built from real Understat pages (the tests use synthetic HTML in
 * Understat's embedding format), and (3) exists to prove the provider seam: nothing
 * downstream of `StdMatchData` knows which vendor produced a row.
 *
 * What Understat is, and is not. It lists SHOTS (both teams, with its own xG) and a
 * roster per match. It has no passes, carries, pressures or freeze frames. So the
 * standardised output holds one `Shot` event per shot and nothing else: every metric
 * that needs other events stays empty or NULL (absence, never zero), and our own xG
 * model cannot score these shots (no freeze frame), so `shots.xg` stays NULL.
 *
 * The vendor's xG is stored in `shots.xg_statsbomb`. That column name is historical:
 * it is "the vendor's own xG", the baseline our model is compared against. Do not mix
 * Understat and StatsBomb rows in one build: team and player ids are Understat's own
 * and may collide with StatsBomb ids.
 *
 * Page format ASSUMPTION (unverified, from the public page source; re-check before a
 * real run): data sits in inline scripts as `var name = JSON.parse('...')` where the
 * string is JavaScript-escaped with `\xNN` sequences. Coordinates are fractions of the
 * pitch (0..1) in the shooting team's attacking frame. A page that no longer matches
 * fails loudly with `UnderstatFormatError`, never with empty data.
 */
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { specId } from '../../config/scopes.ts';
import type { CompSeasonSpec } from '../../config/scopes.ts';
import type {
  StdEvent,
  StdMatchData,
  StdPlayerMatch,
  StdPositionSpell,
} from '../standardise/types.ts';
import type { StdPlayer, StdShot } from '../standardise/types.ts';
import { positionGroupOf } from '../standardise/positions.ts';
import { HttpTransport } from '../transport.ts';
import type { Transport } from '../transport.ts';
import type { CompetitionNames, DataProvider, FetchResult, MatchRef } from './data-provider.ts';

type Json = Record<string, unknown>;

/** Environment switch. Anything but the literal "1" keeps the adapter off. */
export const UNDERSTAT_ENV_FLAG = 'UNDERSTAT_ENABLED';

export const UNDERSTAT_BASE_URL = 'https://understat.com';

/** Pause after each request: Understat is a small site with no stated rate limit, so be gentle. */
export const UNDERSTAT_REQUEST_GAP_MS = 1_500;

/** Pitch size in the standardised frame (StatsBomb yards); Understat's 0..1 fractions scale to it. */
const PITCH_LENGTH_YD = 120;
const PITCH_WIDTH_YD = 80;

const MS_PER_MINUTE = 60_000;
const FIRST_HALF_END_MINUTE = 45;

export class UnderstatDisabledError extends Error {
  constructor() {
    super(
      `The Understat adapter is disabled. Its terms are unverified (docs/PLAN.md D17): set ${UNDERSTAT_ENV_FLAG}=1 to use it locally. It must never run in the public demo.`,
    );
    this.name = 'UnderstatDisabledError';
  }
}

export class UnderstatFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnderstatFormatError';
  }
}

/** StatsBomb competition-season -> Understat league code and season start year. */
export const UNDERSTAT_LEAGUES: Record<
  string,
  { league: string; year: number; seasonName: string }
> = {
  '2_27': { league: 'EPL', year: 2015, seasonName: '2015/2016' },
  '11_27': { league: 'La_liga', year: 2015, seasonName: '2015/2016' },
  '12_27': { league: 'Serie_A', year: 2015, seasonName: '2015/2016' },
  '7_27': { league: 'Ligue_1', year: 2015, seasonName: '2015/2016' },
};

/**
 * Decodes the inline script string. Understat escapes quotes, backslashes and
 * non-ASCII as `\xNN`; decoding BEFORE `JSON.parse` is deliberate, because a
 * `\x5C` in the source stands for the backslash that JSON itself needs.
 */
export function decodeEmbedded(literal: string): string {
  return literal
    .replace(/\\x([0-9A-Fa-f]{2})/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\'/g, "'");
}

/** Pulls `var <name> = JSON.parse('...')` out of a page and parses it. */
export function extractEmbedded(html: string, name: string): unknown {
  const pattern = new RegExp(`${name}\\s*=\\s*JSON\\.parse\\('((?:[^'\\\\]|\\\\.)*)'\\)`);
  const m = pattern.exec(html);
  if (!m || m[1] === undefined) {
    throw new UnderstatFormatError(
      `Understat page has no "${name}" data block; the page format may have changed`,
    );
  }
  try {
    return JSON.parse(decodeEmbedded(m[1]));
  } catch (err) {
    throw new UnderstatFormatError(`Understat "${name}" block is not valid JSON: ${String(err)}`);
  }
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function obj(v: unknown): Json {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
}

/** Understat `result` -> StatsBomb-style shot outcome. OwnGoal is not the shooter's shot: dropped by the caller. */
const OUTCOMES: Record<string, string> = {
  Goal: 'Goal',
  SavedShot: 'Saved',
  MissedShots: 'Off T',
  BlockedShot: 'Blocked',
  ShotOnPost: 'Post',
};

const BODY_PARTS: Record<string, string> = {
  RightFoot: 'Right Foot',
  LeftFoot: 'Left Foot',
  Head: 'Head',
  OtherBodyPart: 'Other',
};

/** `situation` values with an unambiguous StatsBomb `shot_type`; anything else stays NULL. */
const SHOT_TYPES: Record<string, string> = {
  OpenPlay: 'Open Play',
  Penalty: 'Penalty',
  DirectFreekick: 'Free Kick',
  FromCorner: 'Corner',
};

/** Understat's roster position -> a StatsBomb-style position name that `positionGroupOf` understands. */
const ROSTER_POSITIONS: Record<string, string> = {
  GK: 'Goalkeeper',
  DC: 'Center Back',
  DR: 'Right Back',
  DL: 'Left Back',
  DML: 'Left Wing Back',
  DMR: 'Right Wing Back',
  DMC: 'Center Defensive Midfield',
  MC: 'Center Midfield',
  MR: 'Right Midfield',
  ML: 'Left Midfield',
  AMC: 'Center Attacking Midfield',
  AMR: 'Right Wing',
  AML: 'Left Wing',
  FW: 'Center Forward',
  FWR: 'Right Center Forward',
  FWL: 'Left Center Forward',
};

export interface UnderstatMatchRaw {
  /** `shotsData`: `{ h: shot[], a: shot[] }`. */
  shots: { h: Json[]; a: Json[] };
  /** `rostersData`: `{ h: { [rosterId]: row }, a: { ... } }`. */
  rosters: { h: Record<string, Json>; a: Record<string, Json> };
}

/** Maps the two embedded blocks plus the league-page row into the standardised shapes. */
export function standardiseUnderstat(
  listing: Json,
  raw: UnderstatMatchRaw,
  compSeason: string,
): StdMatchData {
  const matchId = num(listing['id']);
  const home = obj(listing['h']);
  const away = obj(listing['a']);
  const homeTeamId = num(home['id']);
  const awayTeamId = num(away['id']);
  if (matchId === null || homeTeamId === null || awayTeamId === null)
    throw new UnderstatFormatError('Understat match row lacks an id or a team id');
  const goals = obj(listing['goals']);
  const datetime = str(listing['datetime']);

  const teamOf = { h: homeTeamId, a: awayTeamId } as const;
  const rawShots = [
    ...raw.shots.h.map((s) => ({ s, side: 'h' as const })),
    ...raw.shots.a.map((s) => ({ s, side: 'a' as const })),
  ]
    .map((e) => ({ ...e, minute: num(e.s['minute']) ?? 0 }))
    .sort((a, b) => a.minute - b.minute);

  const events: StdEvent[] = [];
  const shots: StdShot[] = [];
  for (const { s, side, minute } of rawShots) {
    const outcome = OUTCOMES[String(s['result'])];
    const playerId = num(s['player_id']);
    const sx = num(s['X']);
    const sy = num(s['Y']);
    // Own goals carry the conceding player's id; they are not a shot by that player.
    if (outcome === undefined || playerId === null || sx === null || sy === null) continue;
    const eventId = `us-${String(s['id'])}`;
    const x = sx * PITCH_LENGTH_YD;
    const y = sy * PITCH_WIDTH_YD;
    const bodyPart = BODY_PARTS[String(s['shotType'])] ?? null;
    const situation = String(s['situation']);
    events.push({
      event_id: eventId,
      match_id: matchId,
      idx: events.length + 1,
      period: minute <= FIRST_HALF_END_MINUTE ? 1 : 2,
      minute,
      second: 0,
      t_ms: minute * MS_PER_MINUTE,
      team_id: teamOf[side],
      player_id: playerId,
      possession: null,
      play_pattern: null,
      type: 'Shot',
      outcome,
      x,
      y,
      end_x: null,
      end_y: null,
      body_part: bodyPart,
      under_pressure: false,
      recipient_id: null,
    });
    shots.push({
      event_id: eventId,
      match_id: matchId,
      team_id: teamOf[side],
      player_id: playerId,
      x,
      y,
      minute,
      body_part: bodyPart,
      technique: null,
      shot_type: SHOT_TYPES[situation] ?? null,
      assist_type: null,
      first_time: false,
      under_pressure: false,
      defenders_in_cone: null,
      gk_distance: null,
      gk_off_line: null,
      is_penalty: situation === 'Penalty',
      outcome,
      is_goal: outcome === 'Goal',
      xg: null,
      xg_statsbomb: num(s['xG']),
      key_pass_id: null,
    });
  }

  const playerMatches: StdPlayerMatch[] = [];
  const spells: StdPositionSpell[] = [];
  const players = new Map<number, StdPlayer>();
  for (const side of ['h', 'a'] as const) {
    for (const row of Object.values(raw.rosters[side])) {
      const playerId = num(row['player_id']);
      if (playerId === null) continue;
      const minutes = num(row['time']);
      const posCode = str(row['position']);
      const started = posCode !== null && posCode !== 'Sub';
      const position = posCode ? (ROSTER_POSITIONS[posCode] ?? null) : null;
      const group = positionGroupOf(position);
      playerMatches.push({
        match_id: matchId,
        player_id: playerId,
        team_id: teamOf[side],
        minutes,
        started,
        position_group: group,
      });
      if (position !== null && minutes !== null && minutes > 0) {
        spells.push({
          match_id: matchId,
          player_id: playerId,
          team_id: teamOf[side],
          position,
          position_group: group,
          minutes,
        });
      }
      const name = str(row['player']);
      if (name !== null && !players.has(playerId))
        players.set(playerId, { player_id: playerId, name, nickname: null, country: null });
    }
  }

  return {
    match: {
      matchId,
      compSeason,
      matchDate: datetime ? datetime.slice(0, 10) : '',
      stage: null,
      homeTeamId,
      homeTeamName: str(home['title']) ?? String(homeTeamId),
      awayTeamId,
      awayTeamName: str(away['title']) ?? String(awayTeamId),
      homeScore: num(goals['h']),
      awayScore: num(goals['a']),
      lastUpdated: datetime,
    },
    events,
    shots,
    playerMatches,
    spells,
    players: [...players.values()],
    // Understat gives no substitution minute, so none is invented.
    substitutions: [],
    // Understat has no formation either.
    formations: [],
  };
}

export interface UnderstatOptions {
  transport: Transport;
  rawDir: string;
  /** Read only from the cache; never touch the network. */
  offline?: boolean;
  /** Environment to read the enable flag from (injectable for tests). */
  env?: Record<string, string | undefined>;
}

const INDEX_FILE = 'cache-index.json';

async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, path);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * The adapter. Cache layout under `rawDir`: `league-<code>-<year>.json` (the match
 * list) and `match-<id>.json` (the two extracted blocks, not the HTML). The idempotency
 * stamp is the match's kick-off `datetime`, the only per-match field Understat lists.
 */
export class UnderstatProvider implements DataProvider {
  readonly id = 'understat';
  private readonly transport: Transport;
  private readonly rawDir: string;
  private readonly offline: boolean;
  private index: Record<string, string | null> | null = null;

  constructor(options: UnderstatOptions) {
    if ((options.env ?? process.env)[UNDERSTAT_ENV_FLAG] !== '1')
      throw new UnderstatDisabledError();
    this.transport = options.transport;
    this.rawDir = options.rawDir;
    this.offline = options.offline ?? false;
  }

  private leagueFor(spec: CompSeasonSpec) {
    return UNDERSTAT_LEAGUES[specId(spec)] ?? null;
  }

  private matchPath(matchId: number): string {
    return join(this.rawDir, `match-${matchId}.json`);
  }

  async competitionNames(spec: CompSeasonSpec): Promise<CompetitionNames | null> {
    const league = this.leagueFor(spec);
    return league ? { competitionName: spec.label, seasonName: league.seasonName } : null;
  }

  async listMatches(spec: CompSeasonSpec): Promise<MatchRef[]> {
    const league = this.leagueFor(spec);
    if (!league) return [];
    const cachePath = join(this.rawDir, `league-${league.league}-${league.year}.json`);
    let rows: unknown;
    if (this.offline) {
      try {
        rows = JSON.parse(await readFile(cachePath, 'utf8'));
      } catch {
        throw new Error(`no cached match list ${cachePath}; run data:fetch first`);
      }
    } else {
      const html = await this.transport.getText(`league/${league.league}/${league.year}`);
      rows = extractEmbedded(html, 'datesData');
      await writeAtomic(cachePath, JSON.stringify(rows));
    }
    if (!Array.isArray(rows)) throw new UnderstatFormatError('datesData is not a list');
    const refs: MatchRef[] = [];
    for (const r of rows as Json[]) {
      const matchId = num(r['id']);
      // Fixtures not yet played carry isResult=false and have no shots to fetch.
      if (matchId === null || r['isResult'] !== true) continue;
      refs.push({ matchId, compSeason: specId(spec), lastUpdated: str(r['datetime']), raw: r });
    }
    return refs.sort((a, b) => a.matchId - b.matchId);
  }

  private async loadIndex(): Promise<Record<string, string | null>> {
    if (this.index) return this.index;
    try {
      this.index = JSON.parse(await readFile(join(this.rawDir, INDEX_FILE), 'utf8')) as Record<
        string,
        string | null
      >;
    } catch {
      this.index = {};
    }
    return this.index;
  }

  async isCached(ref: MatchRef): Promise<boolean> {
    const index = await this.loadIndex();
    const key = String(ref.matchId);
    return (
      key in index && index[key] === ref.lastUpdated && (await exists(this.matchPath(ref.matchId)))
    );
  }

  async fetchMatch(ref: MatchRef): Promise<FetchResult> {
    if (await this.isCached(ref)) return 'cached';
    if (this.offline)
      throw new Error(`match ${ref.matchId} is not cached and the provider is offline`);
    const html = await this.transport.getText(`match/${ref.matchId}`);
    const shots = extractEmbedded(html, 'shotsData');
    const rosters = extractEmbedded(html, 'rostersData');
    // Validate the shape before it enters the cache: a changed page must not cache as data.
    if (!Array.isArray(obj(shots)['h']) || !Array.isArray(obj(shots)['a']))
      throw new UnderstatFormatError(`match ${ref.matchId}: shotsData lacks h/a lists`);
    await writeAtomic(this.matchPath(ref.matchId), JSON.stringify({ shots, rosters }));
    (await this.loadIndex())[String(ref.matchId)] = ref.lastUpdated;
    return 'fetched';
  }

  async flush(): Promise<void> {
    if (!this.index) return;
    await writeAtomic(join(this.rawDir, INDEX_FILE), JSON.stringify(this.index));
  }

  async loadMatch(ref: MatchRef): Promise<StdMatchData> {
    const cached = JSON.parse(await readFile(this.matchPath(ref.matchId), 'utf8')) as Json;
    const shots = obj(cached['shots']);
    const rosters = obj(cached['rosters']);
    return standardiseUnderstat(
      ref.raw,
      {
        shots: { h: (shots['h'] as Json[]) ?? [], a: (shots['a'] as Json[]) ?? [] },
        rosters: {
          h: obj(rosters['h']) as Record<string, Json>,
          a: obj(rosters['a']) as Record<string, Json>,
        },
      },
      ref.compSeason,
    );
  }
}

/** Builds the provider over real HTTP. Throws `UnderstatDisabledError` unless UNDERSTAT_ENABLED=1. */
export function createUnderstatProvider(
  rawDir: string,
  options: { offline?: boolean; env?: Record<string, string | undefined> } = {},
): UnderstatProvider {
  const transport = new HttpTransport(UNDERSTAT_BASE_URL, {
    requestGapMs: UNDERSTAT_REQUEST_GAP_MS,
  });
  return new UnderstatProvider({ transport, rawDir, ...options });
}
