/**
 * Age enrichment step: reads players from the built DuckDB, asks Wikidata, keeps the
 * outcome in a state file, writes ambiguous cases to a review CSV, applies the result.
 *
 * Design position:
 * - The state file (`data/review/wikidata-state.<scope>.json`, gitignored) is the
 *   "reviewed mapping": the build re-applies it on every rebuild, so ages survive a
 *   rebuild without another network round trip, and a lookup is never repeated for a
 *   player already decided. It is saved after every batch, so an interrupted run resumes.
 * - A reviewer picks a QID in `wikidata-ambiguous.csv` (`chosen_qid`); the next run
 *   reads the pick, resolves its birth date from the candidates stored in the state
 *   (no network), and marks the player `reviewed`. Blank = unknown, never 0.
 * - Coverage is printed on every run, because the age filter is only honest if the UI
 *   can say how many players it is silent about.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DuckDBConnection } from '@duckdb/node-api';
import { openDuck, rows, sqlString } from '../build/duck.ts';
import type { ScopePaths } from '../paths.ts';
import {
  NAMES_PER_QUERY,
  buildQuery,
  candidatesFor,
  labelsFor,
  parseResponse,
  profileOf,
  resolvePlayer,
} from './wikidata.ts';
import type {
  Candidate,
  MatchStatus,
  PlayerProfile,
  PlayerRef,
  SparqlResponse,
} from './wikidata.ts';

export type EntryStatus = MatchStatus | 'reviewed';

export interface StateEntry {
  name: string;
  country: string | null;
  clubs: string[];
  status: EntryStatus;
  qid?: string;
  birthDate?: string;
  reason: string;
  /** Kept so a reviewer's pick resolves offline. */
  candidates: Candidate[];
  /**
   * Height, foot and nationality of the matched item. Absent on an entry written before
   * these existed (the next run looks it up once); set, even if all-null, once looked up.
   */
  profile?: PlayerProfile;
}

export interface AgeState {
  version: 1;
  scope: string;
  players: Record<string, StateEntry>;
}

export interface AgeCoverage {
  total: number;
  matched: number;
  reviewed: number;
  ambiguous: number;
  unknown: number;
  /** Players with an applied birth date, percent of `total`, one decimal. */
  coveragePct: number;
}

export interface QueryClient {
  query(sparql: string): Promise<SparqlResponse>;
}

export const REVIEW_CSV_NAME = 'wikidata-ambiguous.csv';

export function ageStatePath(paths: Pick<ScopePaths, 'reviewDir'>, scopeName: string): string {
  return join(paths.reviewDir, `wikidata-state.${scopeName}.json`);
}

export function reviewCsvPath(paths: Pick<ScopePaths, 'reviewDir'>): string {
  return join(paths.reviewDir, REVIEW_CSV_NAME);
}

/** Every player in the DB with the clubs they appeared for. */
export async function loadPlayers(conn: DuckDBConnection): Promise<PlayerRef[]> {
  const r = await rows<{
    player_id: number;
    name: string;
    nickname: string | null;
    country: string | null;
    clubs: string[] | null;
  }>(
    conn,
    `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, p.country,
            (SELECT list(DISTINCT t.name ORDER BY t.name)
               FROM player_match pm
               JOIN matches m ON m.match_id = pm.match_id
               JOIN teams t ON t.team_id = pm.team_id AND t.comp_season = m.comp_season
              WHERE pm.player_id = p.player_id) AS clubs
       FROM players p ORDER BY p.player_id`,
  );
  return r.map((p) => ({
    playerId: p.player_id,
    name: p.name,
    nickname: p.nickname,
    country: p.country,
    clubs: p.clubs ?? [],
  }));
}

export async function readState(path: string, scopeName: string): Promise<AgeState> {
  if (!existsSync(path)) return { version: 1, scope: scopeName, players: {} };
  const parsed = JSON.parse(await readFile(path, 'utf8')) as AgeState;
  if (parsed.version !== 1) throw new Error(`${path}: unsupported state version ${parsed.version}`);
  return parsed;
}

/** Written to a temporary name then renamed, so an interrupted run never leaves half a file. */
async function writeAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, path);
}

export async function writeState(path: string, state: AgeState): Promise<void> {
  await writeAtomic(path, `${JSON.stringify(state, null, 1)}\n`);
}

export function coverageOf(state: AgeState, playerIds: number[]): AgeCoverage {
  const c = { total: playerIds.length, matched: 0, reviewed: 0, ambiguous: 0, unknown: 0 };
  for (const id of playerIds) {
    const status = state.players[String(id)]?.status ?? 'unknown';
    c[status] += 1;
  }
  const withAge = c.matched + c.reviewed;
  return { ...c, coveragePct: c.total === 0 ? 0 : Math.round((withAge / c.total) * 1000) / 10 };
}

/* ----------------------------- review CSV ----------------------------- */

const CSV_HEADER = [
  'player_id',
  'name',
  'country',
  'clubs',
  'reason',
  'candidates',
  'chosen_qid',
  'chosen_birth_date',
];

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function describeCandidate(c: Candidate): string {
  const born = c.birthDates.join('/');
  const where = [c.countries.join('+'), c.clubs.slice(0, 4).join('+')].filter(Boolean).join(', ');
  return `${c.qid} born ${born}${where ? ` (${where})` : ''}`;
}

export function renderReviewCsv(state: AgeState): string {
  const lines = [CSV_HEADER.join(',')];
  for (const [id, e] of Object.entries(state.players)) {
    if (e.status !== 'ambiguous') continue;
    lines.push(
      [
        id,
        e.name,
        e.country ?? '',
        e.clubs.join('; '),
        e.reason,
        e.candidates.map(describeCandidate).join(' | '),
        '',
        '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Minimal RFC 4180 reader: quoted cells may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.length > 0)) out.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.length > 0)) out.push(row);
  return out;
}

export interface ReviewOutcome {
  applied: number;
  rejected: string[];
}

/**
 * Applies reviewer picks to the state. A pick that is not among the player's stored
 * candidates is reported and ignored: typing an unrelated QID must not silently invent
 * an age. A candidate with several birth dates needs `chosen_birth_date` to be one of them.
 */
export function applyReview(state: AgeState, csvText: string): ReviewOutcome {
  const table = parseCsv(csvText);
  const header = table[0] ?? [];
  const idCol = header.indexOf('player_id');
  const pickCol = header.indexOf('chosen_qid');
  const dateCol = header.indexOf('chosen_birth_date');
  const outcome: ReviewOutcome = { applied: 0, rejected: [] };
  if (idCol < 0 || pickCol < 0) return outcome;
  for (const row of table.slice(1)) {
    const id = row[idCol]?.trim() ?? '';
    const pick = (row[pickCol] ?? '').trim().toUpperCase();
    if (id === '' || pick === '') continue;
    const entry = state.players[id];
    const candidate = entry?.candidates.find((c) => c.qid === pick);
    if (!entry || !candidate) {
      outcome.rejected.push(`${id}: ${pick} is not one of the listed candidates`);
      continue;
    }
    const chosenDate = (dateCol >= 0 ? (row[dateCol] ?? '') : '').trim();
    const birthDate = candidate.birthDates.length === 1 ? candidate.birthDates[0] : chosenDate;
    if (!birthDate || !candidate.birthDates.includes(birthDate)) {
      outcome.rejected.push(
        `${id}: ${pick} has ${candidate.birthDates.length} birth dates; fill chosen_birth_date with one of ${candidate.birthDates.join(', ')}`,
      );
      continue;
    }
    entry.status = 'reviewed';
    entry.qid = candidate.qid;
    entry.birthDate = birthDate;
    entry.reason = 'chosen in review';
    entry.profile = profileOf(candidate, entry.country);
    outcome.applied += 1;
  }
  return outcome;
}

/* ------------------------------ lookup ------------------------------- */

export interface EnrichOptions {
  players: PlayerRef[];
  state: AgeState;
  client: QueryClient;
  /** Called after each batch so the caller can persist progress. */
  onBatch?: (state: AgeState, done: number, total: number) => Promise<void>;
  /** Re-look-up players already decided as unknown/ambiguous/matched (reviewed picks are kept). */
  refresh?: boolean;
  log?: (line: string) => void;
}

/** Players to look up, grouped so each query carries about NAMES_PER_QUERY distinct labels. */
export function planBatches(players: PlayerRef[]): PlayerRef[][] {
  const batches: PlayerRef[][] = [];
  let current: PlayerRef[] = [];
  let labelCount = 0;
  for (const p of players) {
    const n = labelsFor(p).length;
    if (current.length > 0 && labelCount + n > NAMES_PER_QUERY) {
      batches.push(current);
      current = [];
      labelCount = 0;
    }
    current.push(p);
    labelCount += n;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

function emptyProfile(): PlayerProfile {
  return { heightCm: null, preferredFoot: null, nationality: null };
}

export async function lookupAges(options: EnrichOptions): Promise<number> {
  const { state, client } = options;
  const log = options.log ?? (() => {});
  const todo = options.players.filter((p) => {
    const have = state.players[String(p.playerId)];
    if (!have) return labelsFor(p).length > 0;
    // A decided player with no profile yet is looked up once more to fill height, foot and nationality.
    const needsProfile =
      (have.status === 'matched' || have.status === 'reviewed') && have.profile === undefined;
    return needsProfile || (options.refresh === true && have.status !== 'reviewed');
  });
  const batches = planBatches(todo);
  let done = 0;
  for (const batch of batches) {
    const labels = [...new Set(batch.flatMap(labelsFor))];
    const all = parseResponse(await client.query(buildQuery(labels)));
    for (const p of batch) {
      const result = resolvePlayer(p, candidatesFor(p, all));
      const have = state.players[String(p.playerId)];
      if (have?.status === 'reviewed' && have.qid) {
        // A reviewer's pick stands; only the candidates and the profile are refreshed.
        const picked = result.candidates.find((c) => c.qid === have.qid);
        if (result.candidates.length > 0) have.candidates = result.candidates;
        have.profile = picked ? profileOf(picked, p.country) : emptyProfile();
        continue;
      }
      const entry: StateEntry = {
        name: p.name,
        country: p.country,
        clubs: p.clubs,
        status: result.status,
        reason: result.reason,
        candidates: result.status === 'unknown' ? [] : result.candidates,
      };
      if (result.qid) entry.qid = result.qid;
      if (result.birthDate) entry.birthDate = result.birthDate;
      const matched = result.qid ? result.candidates.find((c) => c.qid === result.qid) : undefined;
      if (matched) entry.profile = profileOf(matched, p.country);
      state.players[String(p.playerId)] = entry;
    }
    done += batch.length;
    log(`  wikidata ${done}/${todo.length} players`);
    if (options.onBatch) await options.onBatch(state, done, todo.length);
  }
  return todo.length;
}

/* ------------------------------- apply ------------------------------- */

/**
 * Writes matched/reviewed birth dates into `players`, with height, foot and nationality for
 * the same players where the state has them. Used both by the enrich command and by the
 * build (so a rebuild keeps them), and safe to repeat. Returns the number of rows updated.
 */
export async function applyAges(conn: DuckDBConnection, state: AgeState): Promise<number> {
  const values: string[] = [];
  for (const [id, e] of Object.entries(state.players)) {
    if ((e.status !== 'matched' && e.status !== 'reviewed') || !e.birthDate || !e.qid) continue;
    // Interpolated into SQL: both are validated shapes, never free text.
    if (!/^\d+$/.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(e.birthDate) || !/^Q\d+$/.test(e.qid))
      continue;
    const profile = e.profile;
    const height =
      profile?.heightCm != null && Number.isInteger(profile.heightCm) ? profile.heightCm : null;
    const foot =
      profile?.preferredFoot === 'left' ||
      profile?.preferredFoot === 'right' ||
      profile?.preferredFoot === 'both'
        ? `'${profile.preferredFoot}'`
        : 'NULL';
    const nationality = profile?.nationality ? sqlString(profile.nationality) : 'NULL';
    values.push(
      `(${id}, DATE '${e.birthDate}', '${e.qid}', ${height ?? 'NULL'}::INTEGER, ${foot}::VARCHAR, ${nationality}::VARCHAR)`,
    );
  }
  const chunk = 500;
  for (let i = 0; i < values.length; i += chunk) {
    await conn.run(
      `UPDATE players SET birth_date = v.birth_date, birth_date_source = 'wikidata', wikidata_qid = v.qid,
              height_cm = v.height_cm, preferred_foot = v.preferred_foot, nationality = v.nationality
         FROM (VALUES ${values.slice(i, i + chunk).join(', ')}) AS v(player_id, birth_date, qid, height_cm, preferred_foot, nationality)
        WHERE players.player_id = v.player_id`,
    );
  }
  return values.length;
}

/** The build hook: apply the state file if one exists. A missing file means "not enriched yet". */
export async function applyAgeStateFile(
  conn: DuckDBConnection,
  statePath: string,
  scopeName: string,
): Promise<number> {
  if (!existsSync(statePath)) return 0;
  return applyAges(conn, await readState(statePath, scopeName));
}

/* ----------------------------- orchestrate ---------------------------- */

export interface RunEnrichOptions {
  duckdbPath: string;
  statePath: string;
  csvPath: string;
  scopeName: string;
  client: QueryClient;
  refresh?: boolean;
  log?: (line: string) => void;
}

export async function runEnrichAge(options: RunEnrichOptions): Promise<AgeCoverage> {
  const log = options.log ?? (() => {});
  const state = await readState(options.statePath, options.scopeName);
  const reader = await openDuck(options.duckdbPath, true);
  let players: PlayerRef[];
  try {
    players = await loadPlayers(reader.conn);
  } finally {
    reader.close();
  }

  if (existsSync(options.csvPath)) {
    const review = applyReview(state, await readFile(options.csvPath, 'utf8'));
    if (review.applied > 0)
      log(`review: applied ${review.applied} pick(s) from ${options.csvPath}`);
    for (const r of review.rejected) log(`review: ignored ${r}`);
  }

  const looked = await lookupAges({
    players,
    state,
    client: options.client,
    ...(options.refresh ? { refresh: true } : {}),
    log,
    onBatch: (s) => writeState(options.statePath, s),
  });
  await writeState(options.statePath, state);
  await writeAtomic(options.csvPath, renderReviewCsv(state));

  const writer = await openDuck(options.duckdbPath, false);
  let applied: number;
  try {
    applied = await applyAges(writer.conn, state);
    await writer.conn.run('CHECKPOINT');
  } finally {
    writer.close();
  }
  const cov = coverageOf(
    state,
    players.map((p) => p.playerId),
  );
  log(`looked up ${looked} player(s); applied ${applied} birth date(s) to the database`);
  log(
    `age coverage: ${cov.matched + cov.reviewed}/${cov.total} = ${cov.coveragePct}% ` +
      `(matched ${cov.matched}, reviewed ${cov.reviewed}); ambiguous ${cov.ambiguous} -> ${options.csvPath}; unknown ${cov.unknown} (kept NULL)`,
  );
  return cov;
}
