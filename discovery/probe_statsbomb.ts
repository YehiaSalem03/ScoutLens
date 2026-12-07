/**
 * StatsBomb Open Data probe (docs/statsbomb-findings.md is derived from its output).
 *
 * Design position: the probe records COUNTS AND FIELD SUMMARIES ONLY. StatsBomb's
 * licence (docs/DATA_LICENCES.md, sections 1.2.1 and 7) forbids redistributing the
 * data, so nothing the probe writes to discovery/samples/ may contain an event, a
 * lineup row, a player name or a coordinate. Every sample file is a number or a
 * field-name list, which is still enough to re-derive each figure in the findings.
 *
 * Run: `pnpm discovery:probe` (all comp-seasons, summary), or
 *      `pnpm --filter discovery probe -- --comps 2/27 --summary-only`.
 * Flags: --comps <cid/sid,...>  default 2/27 (the dev scope).
 *        --summary-only         counts from competitions.json and matches/ only;
 *                               skips the one-match event census.
 *        --all-competitions     also summarise all competition-seasons in competitions.json.
 *        --out <dir>            default discovery/samples.
 * No credentials are needed: the data is public on raw.githubusercontent.com.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE_URL = 'https://raw.githubusercontent.com/statsbomb/open-data/master/data';

/** Pause between requests so the probe stays polite towards GitHub's raw host. */
const REQUEST_GAP_MS = 150;

type Json = Record<string, unknown>;

export interface ProbeArgs {
  comps: string[];
  summaryOnly: boolean;
  allCompetitions: boolean;
  outDir: string;
}

const HERE = dirname(fileURLToPath(import.meta.url));

/** Parses argv. A bare `--` is skipped because pnpm may forward it literally. */
export function parseArgs(argv: string[]): ProbeArgs {
  const args: ProbeArgs = {
    comps: ['2/27'],
    summaryOnly: false,
    allCompetitions: false,
    outDir: join(HERE, 'samples'),
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--') continue;
    if (flag === '--summary-only') args.summaryOnly = true;
    else if (flag === '--all-competitions') args.allCompetitions = true;
    else if (flag === '--comps') {
      const value = argv[++i];
      if (!value) throw new Error('--comps needs a value like 2/27,11/27');
      args.comps = value.split(',').map((c) => c.trim());
      for (const c of args.comps) {
        if (!/^\d+\/\d+$/.test(c)) throw new Error(`bad comp-season "${c}", expected cid/sid`);
      }
    } else if (flag === '--out') {
      const value = argv[++i];
      if (!value) throw new Error('--out needs a directory');
      args.outDir = value;
    } else {
      throw new Error(`unknown flag ${flag}`);
    }
  }
  return args;
}

/**
 * Decodes bytes as UTF-8 explicitly. Reading through a locale-dependent stream on
 * Windows produced mojibake ("CÃ©sar") during planning (trap 3 in the findings).
 */
async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}/${path}`);
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}`);
  const text = new TextDecoder('utf-8').decode(await res.arrayBuffer());
  await new Promise((r) => setTimeout(r, REQUEST_GAP_MS));
  return JSON.parse(text) as T;
}

export interface MatchesSummary {
  competition: string;
  matches: number;
  teams: number;
  /** Teams with at least two thirds of the busiest team's matches (trap 6 rule). */
  teamsWithTwoThirdsOfMax: number;
  maxMatchesForOneTeam: number;
  nullDataVersion: number;
  matchStatus: Record<string, number>;
  matchStatus360: Record<string, number>;
  withLastUpdated: number;
  firstMatchDate: string | null;
  lastMatchDate: string | null;
}

function bump(into: Record<string, number>, key: unknown): void {
  const k = String(key);
  into[k] = (into[k] ?? 0) + 1;
}

/** Reduces a matches/<cid>/<sid>.json array to counts. Exported for tests. */
export function summariseMatches(competition: string, matches: Json[]): MatchesSummary {
  const perTeam = new Map<unknown, number>();
  const matchStatus: Record<string, number> = {};
  const matchStatus360: Record<string, number> = {};
  const dates: string[] = [];
  let nullDataVersion = 0;
  let withLastUpdated = 0;
  for (const m of matches) {
    for (const side of ['home_team', 'away_team'] as const) {
      const t = m[side] as Json | undefined;
      const id = t?.[`${side}_id`];
      perTeam.set(id, (perTeam.get(id) ?? 0) + 1);
    }
    bump(matchStatus, m['match_status']);
    bump(matchStatus360, m['match_status_360']);
    const meta = m['metadata'] as Json | undefined;
    if (!meta || meta['data_version'] == null) nullDataVersion++;
    if (m['last_updated']) withLastUpdated++;
    if (typeof m['match_date'] === 'string') dates.push(m['match_date']);
  }
  const counts = [...perTeam.values()];
  const max = counts.length ? Math.max(...counts) : 0;
  dates.sort();
  return {
    competition,
    matches: matches.length,
    teams: perTeam.size,
    maxMatchesForOneTeam: max,
    teamsWithTwoThirdsOfMax: counts.filter((c) => c >= (2 / 3) * max).length,
    nullDataVersion,
    matchStatus,
    matchStatus360,
    withLastUpdated,
    firstMatchDate: dates[0] ?? null,
    lastMatchDate: dates[dates.length - 1] ?? null,
  };
}

export interface EventCensus {
  events: number;
  eventTypes: Record<string, number>;
  shots: number;
  shotsWithFreezeFrame: number;
  shotsWithStatsbombXg: number;
  shotsWithKeyPassId: number;
  shotsUnderPressure: number;
  passes: number;
  passesWithBodyPart: number;
  passesWithOutcome: number;
  passesUnderPressure: number;
  eventsWithUnderPressureKey: number;
  eventsWithCounterpressKey: number;
  ownGoalEvents: number;
  eventsWithLocation: number;
  maxX: number;
  maxY: number;
}

/** Field-presence census over one match's events. Exported for tests. */
export function censusEvents(events: Json[]): EventCensus {
  const c: EventCensus = {
    events: events.length,
    eventTypes: {},
    shots: 0,
    shotsWithFreezeFrame: 0,
    shotsWithStatsbombXg: 0,
    shotsWithKeyPassId: 0,
    shotsUnderPressure: 0,
    passes: 0,
    passesWithBodyPart: 0,
    passesWithOutcome: 0,
    passesUnderPressure: 0,
    eventsWithUnderPressureKey: 0,
    eventsWithCounterpressKey: 0,
    ownGoalEvents: 0,
    eventsWithLocation: 0,
    maxX: 0,
    maxY: 0,
  };
  for (const e of events) {
    const typeName = (e['type'] as Json | undefined)?.['name'];
    bump(c.eventTypes, typeName);
    if ('under_pressure' in e) c.eventsWithUnderPressureKey++;
    if ('counterpress' in e) c.eventsWithCounterpressKey++;
    const loc = e['location'];
    if (Array.isArray(loc) && loc.length >= 2) {
      c.eventsWithLocation++;
      c.maxX = Math.max(c.maxX, Number(loc[0]));
      c.maxY = Math.max(c.maxY, Number(loc[1]));
    }
    if (typeName === 'Own Goal Against' || typeName === 'Own Goal For') c.ownGoalEvents++;
    if (typeName === 'Shot') {
      c.shots++;
      const s = (e['shot'] ?? {}) as Json;
      if (s['freeze_frame']) c.shotsWithFreezeFrame++;
      if (typeof s['statsbomb_xg'] === 'number') c.shotsWithStatsbombXg++;
      if (s['key_pass_id']) c.shotsWithKeyPassId++;
      if (e['under_pressure']) c.shotsUnderPressure++;
    } else if (typeName === 'Pass') {
      c.passes++;
      const p = (e['pass'] ?? {}) as Json;
      if (p['body_part']) c.passesWithBodyPart++;
      if (p['outcome']) c.passesWithOutcome++;
      if (e['under_pressure']) c.passesUnderPressure++;
    }
  }
  return c;
}

export interface LineupCensus {
  teams: number;
  players: number;
  playerKeys: string[];
  withBirthDate: number;
  withPositions: number;
  withCards: number;
}

/** Lineup field census: the keys list is how "no birth date" is proven. */
export function censusLineups(lineups: Json[]): LineupCensus {
  const keys = new Set<string>();
  let players = 0;
  let withBirthDate = 0;
  let withPositions = 0;
  let withCards = 0;
  for (const team of lineups) {
    for (const p of (team['lineup'] as Json[] | undefined) ?? []) {
      players++;
      for (const k of Object.keys(p)) keys.add(k);
      if ('birth_date' in p || 'date_of_birth' in p || 'birthdate' in p) withBirthDate++;
      if (Array.isArray(p['positions']) && p['positions'].length > 0) withPositions++;
      if (Array.isArray(p['cards']) && p['cards'].length > 0) withCards++;
    }
  }
  return {
    teams: lineups.length,
    players,
    playerKeys: [...keys].sort(),
    withBirthDate,
    withPositions,
    withCards,
  };
}

async function writeSample(outDir: string, name: string, value: unknown): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, name), JSON.stringify(value, null, 2) + '\n', 'utf-8');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const competitions = await getJson<Json[]>('competitions.json');
  const key = (c: Json) => `${c['competition_id']}/${c['season_id']}`;

  const competitionSummary = {
    probedAt: new Date().toISOString().slice(0, 10),
    competitionSeasons: competitions.length,
    // match_available_360 here is the trusted 360 signal (trap 2); match_status_360 on a match is not.
    with360Available: competitions.filter((c) => c['match_available_360'] != null).length,
    entries: args.allCompetitions
      ? competitions.map((c) => ({
          key: key(c),
          name: `${c['competition_name']} ${c['season_name']}`,
          gender: c['competition_gender'],
          match_available: c['match_available'] ?? null,
          match_available_360: c['match_available_360'] ?? null,
        }))
      : undefined,
  };
  await writeSample(args.outDir, 'competitions-summary.json', competitionSummary);
  console.log(
    `competitions.json: ${competitionSummary.competitionSeasons} competition-seasons, ` +
      `${competitionSummary.with360Available} with match_available_360`,
  );

  const summaries: MatchesSummary[] = [];
  let firstMatchId: number | null = null;
  for (const comp of args.comps) {
    const meta = competitions.find((c) => key(c) === comp);
    if (!meta) {
      console.error(`  ${comp}: not in competitions.json`);
      continue;
    }
    const matches = await getJson<Json[]>(`matches/${comp}.json`);
    const name = `${meta['competition_name']} ${meta['season_name']}`;
    const s = summariseMatches(name, matches);
    summaries.push(s);
    firstMatchId ??= (matches[0]?.['match_id'] as number | undefined) ?? null;
    console.log(
      `  ${comp} ${name}: ${s.matches} matches, ${s.teams} teams, ` +
        `${s.teamsWithTwoThirdsOfMax} with >= 2/3 of max, ${s.nullDataVersion} null data_version, ` +
        `claimed match_available=${meta['match_available'] ?? 'null'}`,
    );
    await writeSample(args.outDir, `matches-${comp.replace('/', '-')}.json`, {
      ...s,
      competitionLevel: {
        match_available: meta['match_available'] ?? null,
        match_available_360: meta['match_available_360'] ?? null,
      },
    });
  }

  if (!args.summaryOnly && firstMatchId != null) {
    const events = await getJson<Json[]>(`events/${firstMatchId}.json`);
    const lineups = await getJson<Json[]>(`lineups/${firstMatchId}.json`);
    const census = {
      matchId: firstMatchId,
      events: censusEvents(events),
      lineups: censusLineups(lineups),
    };
    await writeSample(args.outDir, `census-match-${firstMatchId}.json`, census);
    console.log(
      `  census match ${firstMatchId}: ${census.events.events} events, ${census.events.shots} shots, ` +
        `${census.lineups.players} lineup players, ${census.lineups.withBirthDate} with birth date`,
    );
  }
  console.log(`samples written to ${args.outDir} (counts only)`);
}

if (import.meta.main) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  });
}
