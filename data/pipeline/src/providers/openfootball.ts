/**
 * openfootball provider: Premier League 2015/16 results, used ONLY as a cross-check.
 *
 * Design position: the StatsBomb scores are what the product uses; this file is an
 * independent second source (openfootball/football.json, a public-domain dataset) that
 * `data:check` compares them against, by date plus team name. It never feeds a metric.
 * Because it is a convenience check and not part of the build, every failure (offline,
 * a missing or malformed file, a changed layout) degrades to a `warn` and the check falls
 * back to the hard-coded final table in check.ts. Nothing here throws to its caller.
 *
 * The raw file is cached under `data/raw/openfootball/` (gitignored, like all raw data).
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { REPO_ROOT } from '../paths.ts';
import { HttpTransport } from '../transport.ts';
import type { Transport } from '../transport.ts';

export const OPENFOOTBALL_BASE_URL =
  'https://raw.githubusercontent.com/openfootball/football.json/master';

/** The one file the check reads: the 2015/16 English Premier League. */
export const OPENFOOTBALL_PL_1516 = { path: '2015-16/en.1.json', cacheName: '2015-16.en.1.json' };

export interface OpenFootballMatch {
  /** `YYYY-MM-DD`. */
  date: string;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
}

export interface OpenFootballLoad {
  /** NULL when the file could not be read; `note` then says why. */
  matches: OpenFootballMatch[] | null;
  note: string;
}

type Json = Record<string, unknown>;

const obj = (v: unknown): Json | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : undefined;

const goalPair = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length < 2) return null;
  const [a, b] = v as unknown[];
  return Number.isInteger(a) && Number.isInteger(b) ? [a as number, b as number] : null;
};

/**
 * Parses `{ matches: [{ date, team1, team2, score: { ft: [h, a] } }] }`. A match without a
 * full-time score (not played) is skipped. Throws on JSON that is not this shape at all.
 */
export function parseOpenFootball(text: string): OpenFootballMatch[] {
  const root = obj(JSON.parse(text));
  const list = root?.['matches'];
  if (!Array.isArray(list)) throw new Error('openfootball: no "matches" array');
  const out: OpenFootballMatch[] = [];
  for (const raw of list) {
    const m = obj(raw);
    const ft = goalPair(obj(m?.['score'])?.['ft']);
    const date = m?.['date'];
    const home = m?.['team1'];
    const away = m?.['team2'];
    if (!ft || typeof date !== 'string' || typeof home !== 'string' || typeof away !== 'string')
      continue;
    out.push({ date, home, away, homeGoals: ft[0], awayGoals: ft[1] });
  }
  return out;
}

export function openFootballCacheDir(): string {
  return resolve(process.env['DATA_DIR'] ?? join(REPO_ROOT, 'data'), 'raw', 'openfootball');
}

export interface LoadOptions {
  cacheDir?: string;
  /** Injected in tests; defaults to HTTPS against GitHub raw. */
  transport?: Transport;
}

/** Reads the cached file, else fetches and caches it. Never throws. */
export async function loadOpenFootball(options: LoadOptions = {}): Promise<OpenFootballLoad> {
  const cacheDir = options.cacheDir ?? openFootballCacheDir();
  const cached = join(cacheDir, OPENFOOTBALL_PL_1516.cacheName);
  let text = await readFile(cached, 'utf8').catch(() => null);
  let fetched = false;
  if (text === null) {
    try {
      const transport =
        options.transport ??
        new HttpTransport(OPENFOOTBALL_BASE_URL, { retries: 2, timeoutMs: 20_000 });
      text = await transport.getText(OPENFOOTBALL_PL_1516.path);
      fetched = true;
    } catch (err) {
      return { matches: null, note: `openfootball file unavailable (${String(err)})` };
    }
  }
  try {
    const matches = parseOpenFootball(text);
    if (fetched) {
      // Written to a temporary name then renamed, so an interrupted run never leaves half a file.
      try {
        await mkdir(dirname(cached), { recursive: true });
        await writeFile(`${cached}.tmp`, text, 'utf8');
        await rename(`${cached}.tmp`, cached);
      } catch {
        // A cache that cannot be written only costs a refetch next time.
      }
    }
    return { matches, note: `${matches.length} matches` };
  } catch (err) {
    return { matches: null, note: `openfootball file unreadable (${String(err)})` };
  }
}

/* ------------------------------- comparison ------------------------------- */

/** Team names that differ between the two sources beyond the "FC" and accent noise folded away. */
const TEAM_ALIASES: Readonly<Record<string, string>> = {
  'man city': 'manchester city',
  'man united': 'manchester united',
  'man utd': 'manchester united',
  spurs: 'tottenham hotspur',
  tottenham: 'tottenham hotspur',
  'west brom': 'west bromwich albion',
  newcastle: 'newcastle united',
  leicester: 'leicester city',
  norwich: 'norwich city',
  swansea: 'swansea city',
  stoke: 'stoke city',
  'west ham': 'west ham united',
};

/** Lowercase, no accents or punctuation, no "FC"/"AFC" token, aliases applied: "Arsenal FC" equals "Arsenal". */
export function foldTeam(name: string): string {
  const folded = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(a ?f ?c|f ?c)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return TEAM_ALIASES[folded] ?? folded;
}

export interface BuiltMatch {
  date: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
}

export interface Comparison {
  /** Built matches found in the reference by date and teams. */
  compared: number;
  /** Matches whose score differs, as "date Home h-a Away (openfootball h-a)". */
  scoreMismatches: string[];
  /** Built matches with no reference match on that date between those teams. */
  unmatchedBuilt: string[];
  /** Reference matches that no built match corresponds to. */
  unmatchedReference: number;
  /** Teams whose points from the reference results differ from the built table. */
  tableMismatches: string[];
}

const keyOf = (date: string, home: string, away: string): string =>
  `${date}|${foldTeam(home)}|${foldTeam(away)}`;

/** Compares built scores and the built points table with the reference, matching on date plus team. */
export function compareWithOpenFootball(
  built: BuiltMatch[],
  reference: OpenFootballMatch[],
  builtPoints: Readonly<Record<string, number>>,
): Comparison {
  const refByKey = new Map(reference.map((m) => [keyOf(m.date, m.home, m.away), m]));
  const scoreMismatches: string[] = [];
  const unmatchedBuilt: string[] = [];
  const seen = new Set<string>();
  let compared = 0;
  for (const m of built) {
    const key = keyOf(m.date, m.home, m.away);
    const ref = refByKey.get(key);
    if (!ref) {
      unmatchedBuilt.push(`${m.date} ${m.home} v ${m.away}`);
      continue;
    }
    seen.add(key);
    compared += 1;
    if (ref.homeGoals !== m.homeScore || ref.awayGoals !== m.awayScore)
      scoreMismatches.push(
        `${m.date} ${m.home} ${m.homeScore}-${m.awayScore} ${m.away} (openfootball ${ref.homeGoals}-${ref.awayGoals})`,
      );
  }

  // The table the reference results give: 3 for a win, 1 for a draw.
  const refPoints = new Map<string, number>();
  const add = (team: string, pts: number): void => {
    const k = foldTeam(team);
    refPoints.set(k, (refPoints.get(k) ?? 0) + pts);
  };
  for (const m of reference) {
    add(m.home, m.homeGoals > m.awayGoals ? 3 : m.homeGoals === m.awayGoals ? 1 : 0);
    add(m.away, m.awayGoals > m.homeGoals ? 3 : m.homeGoals === m.awayGoals ? 1 : 0);
  }
  const tableMismatches: string[] = [];
  for (const [team, pts] of Object.entries(builtPoints)) {
    const want = refPoints.get(foldTeam(team));
    if (want !== pts) tableMismatches.push(`${team} ${pts} (openfootball ${want ?? 'missing'})`);
  }
  return {
    compared,
    scoreMismatches,
    unmatchedBuilt,
    unmatchedReference: reference.length - seen.size,
    tableMismatches,
  };
}
