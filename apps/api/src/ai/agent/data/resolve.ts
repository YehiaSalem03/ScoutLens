/**
 * Names to ids: nickname, full name, surname or accent-free spelling.
 *
 * Design position: the best kind of match wins, and two players matching equally well are both
 * returned. Picking the one with more minutes would answer about the wrong player without saying
 * so. A player is resolved to the competition-season the page would open (most minutes), a team to
 * the one with most matches.
 */
import type { PositionGroupId } from '@scoutlens/shared';
import type { Db } from '../../../data/duckdb.service';
import { ToolInputError } from '../tools/types';
import { Entities, figure, shownName, type DataOutcome } from './figures';

export interface PlayerRow {
  player_id: number;
  name: string;
  nickname: string | null;
  comp_season: string;
  team_id: number | null;
  team: string | null;
  position_group: PositionGroupId | null;
  role: string | null;
  minutes: number;
  matches: number;
  age: number | null;
}

export interface TeamRow {
  team_id: number;
  name: string;
  comp_season: string;
}

/** Most candidates an ambiguous name lists. */
const MAX_CANDIDATES = 8;

/** Letters that Unicode decomposition leaves whole. */
const PLAIN: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe' };

const TEAM_ALIASES: Record<string, string> = {
  spurs: 'tottenham hotspur',
  'man city': 'manchester city',
  'man utd': 'manchester united',
  'man united': 'manchester united',
};

export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[øłđßæœ]/g, (c) => PLAIN[c] ?? c)
    .replace(/['’‘`]/g, '')
    .replace(/[.\-_\s]+/g, ' ')
    .trim();
}

/** The rows matching at the strongest level that matches anything. */
export function matchNames<T>(
  rows: readonly T[],
  namesOf: (row: T) => { shown: string; full: string },
  query: string,
): T[] {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(' ');
  const folded = rows.map((row) => {
    const n = namesOf(row);
    return { row, shown: fold(n.shown), full: fold(n.full) };
  });
  const has = (name: string) => words.every((w) => name.split(' ').includes(w));
  const levels: Array<(c: (typeof folded)[number]) => boolean> = [
    (c) => c.shown === q || c.full === q,
    (c) => ` ${c.shown}`.endsWith(` ${q}`),
    (c) => has(c.shown),
    (c) => has(c.full),
    (c) =>
      words.every(
        (w) => w.length >= 3 && `${c.shown} ${c.full}`.split(' ').some((n) => n.startsWith(w)),
      ),
  ];
  for (const level of levels) {
    const hits = folded.filter(level);
    if (hits.length > 0) return hits.map((h) => h.row);
  }
  return [];
}

/**
 * The id of a competition-season as a model may write it: the id itself, or words such as "Premier
 * League 2015/16". Anything else is an error that lists what is loaded, because a season that is
 * not there must not be answered from another one.
 */
export async function seasonId(db: Db, comp: string): Promise<string> {
  const seasons = await db.all<{ comp_season: string; name: string; season_name: string }>(
    'SELECT comp_season, name, season_name FROM competitions ORDER BY comp_season',
  );
  if (seasons.some((s) => s.comp_season === comp)) return comp;
  const asked = comp.toLowerCase();
  const year = /\b(?:19|20)\d\d\b/.exec(asked)?.[0];
  const sameYear = seasons.filter((s) => year !== undefined && s.season_name.startsWith(year));
  const named = sameYear.filter((s) => asked.includes(s.name.toLowerCase()));
  const found = named.length > 0 ? named : sameYear;
  if (found.length === 1 && found[0]) return found[0].comp_season;
  const loaded = seasons.map((s) => `${s.name} ${s.season_name}`).join(', ');
  throw new ToolInputError(`No season "${comp}" in the data. Loaded: ${loaded}. Leave comp out.`);
}

/** The competition-season a tool works in when the caller names none: the fullest one. */
export async function resolveComp(db: Db, comp?: string): Promise<string> {
  if (comp) {
    const [row] = await db.all<{ n: number }>(
      'SELECT count(*)::INTEGER AS n FROM player_season WHERE comp_season = ?',
      [comp],
    );
    if (!row || row.n === 0) throw new ToolInputError('No such competition-season.');
    return comp;
  }
  const [row] = await db.all<{ comp_season: string }>(
    `SELECT comp_season FROM (
       SELECT comp_season, count(*) AS teams, 0 AS players FROM team_season GROUP BY comp_season
       UNION ALL
       SELECT comp_season, 0, count(*) FROM player_season GROUP BY comp_season
     ) GROUP BY comp_season ORDER BY sum(teams) DESC, sum(players) DESC, comp_season LIMIT 1`,
  );
  if (!row) throw new ToolInputError('There is no data loaded.');
  return row.comp_season;
}

/** One row per player: in `comp`, or in the season the player played most. */
export async function readPlayers(db: Db, comp?: string): Promise<PlayerRow[]> {
  const rows = await db.all<PlayerRow>(
    `WITH ps AS (
       SELECT comp_season, player_id, sum(minutes) AS minutes, sum(matches) AS matches,
              arg_max(position_group, minutes) AS position_group,
              arg_max(team_id, minutes) AS team_id,
              arg_max(role_label, minutes) AS role_label, max(age_at_start) AS age
       FROM player_season WHERE ? IS NULL OR comp_season = ?
       GROUP BY comp_season, player_id
     )
     SELECT ps.player_id::INTEGER AS player_id, p.name, p.nickname, ps.comp_season,
            ps.team_id::INTEGER AS team_id, t.name AS team, ps.position_group,
            ps.role_label AS role, ps.minutes::DOUBLE AS minutes, ps.matches::INTEGER AS matches,
            ps.age::DOUBLE AS age
     FROM ps
     JOIN players p ON p.player_id = ps.player_id
     LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ps.comp_season
     ORDER BY ps.minutes DESC, ps.comp_season, ps.player_id`,
    [comp ?? null, comp ?? null],
  );
  const seen = new Map<number, PlayerRow>();
  for (const r of rows) if (!seen.has(r.player_id)) seen.set(r.player_id, r);
  return [...seen.values()];
}

/** One player, or the candidates when the name fits several. */
export async function findPlayer(
  db: Db,
  query: string,
  comp?: string,
): Promise<{ player: PlayerRow } | { ambiguous: DataOutcome }> {
  const hits = matchNames(
    await readPlayers(db, comp),
    (r) => ({ shown: shownName(r), full: r.name }),
    query,
  );
  const [first] = hits;
  if (!first) throw new ToolInputError(`No player called "${query}" in the data.`);
  if (hits.length === 1) return { player: first };
  const entities = new Entities();
  const candidates = hits.slice(0, MAX_CANDIDATES).map((r) => ({
    name: entities.player(r.player_id, shownName(r)),
    team: entities.team(r.team_id, r.team),
    position: r.position_group,
    minutes: figure(r.minutes, `${shownName(r)} minutes`, 'minutes'),
  }));
  return { ambiguous: ambiguous(query, 'players', hits.length, candidates, entities) };
}

export async function findTeam(
  db: Db,
  query: string,
  comp?: string,
): Promise<{ team: TeamRow } | { ambiguous: DataOutcome }> {
  const rows = await db.all<TeamRow>(
    `SELECT t.team_id::INTEGER AS team_id, t.name, t.comp_season
     FROM teams t
     LEFT JOIN team_season ts ON ts.team_id = t.team_id AND ts.comp_season = t.comp_season
     WHERE ? IS NULL OR t.comp_season = ?
     ORDER BY ts.matches DESC NULLS LAST, t.comp_season, t.team_id`,
    [comp ?? null, comp ?? null],
  );
  const teams = new Map<number, TeamRow>();
  for (const r of rows) if (!teams.has(r.team_id)) teams.set(r.team_id, r);
  const hits = matchNames(
    [...teams.values()],
    (r) => ({ shown: r.name, full: r.name }),
    TEAM_ALIASES[fold(query)] ?? query,
  );
  const [first] = hits;
  if (!first) throw new ToolInputError(`No team called "${query}" in the data.`);
  if (hits.length === 1) return { team: first };
  const entities = new Entities();
  const candidates = hits
    .slice(0, MAX_CANDIDATES)
    .map((r) => ({ name: entities.team(r.team_id, r.name) }));
  return { ambiguous: ambiguous(query, 'teams', hits.length, candidates, entities) };
}

function ambiguous(
  query: string,
  kind: 'players' | 'teams',
  total: number,
  candidates: unknown[],
  entities: Entities,
): DataOutcome {
  return {
    title: `"${query}" matches ${total} ${kind}`,
    data: {
      ambiguous: {
        query,
        ask: `Several ${kind} match this name. Call again with a fuller name.`,
        candidates,
      },
    },
    entities: entities.all(),
    caveats: [],
  };
}
