/**
 * Writes standardised matches to Parquet (the pipeline's intermediate, gitignored).
 *
 * Design position: matches are streamed to NDJSON as they are standardised and only
 * converted to Parquet at the end, so memory stays flat across 380 matches (about
 * 1.4 million events) and a crash leaves no half-written Parquet. DuckDB does the
 * conversion; the column types below are the Parquet contract that Python reads and
 * that sql/schema.sql ingests (UUIDs and dates travel as text and are cast on load).
 */
import { appendFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { openDuck, sqlString } from '../build/duck.ts';
import type { StdMatchData } from './types.ts';

type Cols = readonly (readonly [string, string])[];

export const PARQUET_TABLES = {
  events: [
    ['event_id', 'VARCHAR'],
    ['match_id', 'INTEGER'],
    ['idx', 'INTEGER'],
    ['period', 'INTEGER'],
    ['minute', 'INTEGER'],
    ['second', 'INTEGER'],
    ['t_ms', 'BIGINT'],
    ['team_id', 'INTEGER'],
    ['player_id', 'INTEGER'],
    ['possession', 'INTEGER'],
    ['play_pattern', 'VARCHAR'],
    ['type', 'VARCHAR'],
    ['outcome', 'VARCHAR'],
    ['x', 'DOUBLE'],
    ['y', 'DOUBLE'],
    ['end_x', 'DOUBLE'],
    ['end_y', 'DOUBLE'],
    ['body_part', 'VARCHAR'],
    ['under_pressure', 'BOOLEAN'],
    ['recipient_id', 'INTEGER'],
    ['pass_type', 'VARCHAR'],
    ['pass_height', 'VARCHAR'],
    ['pass_technique', 'VARCHAR'],
    ['pass_cross', 'BOOLEAN'],
    ['pass_cut_back', 'BOOLEAN'],
    ['pass_switch', 'BOOLEAN'],
    ['gk_type', 'VARCHAR'],
    ['duel_type', 'VARCHAR'],
    ['card', 'VARCHAR'],
    ['aerial_won', 'BOOLEAN'],
    ['counterpress', 'BOOLEAN'],
    ['possession_team_id', 'INTEGER'],
  ],
  shots: [
    ['event_id', 'VARCHAR'],
    ['match_id', 'INTEGER'],
    ['team_id', 'INTEGER'],
    ['player_id', 'INTEGER'],
    ['x', 'DOUBLE'],
    ['y', 'DOUBLE'],
    ['minute', 'INTEGER'],
    ['body_part', 'VARCHAR'],
    ['technique', 'VARCHAR'],
    ['shot_type', 'VARCHAR'],
    ['assist_type', 'VARCHAR'],
    ['first_time', 'BOOLEAN'],
    ['under_pressure', 'BOOLEAN'],
    ['defenders_in_cone', 'INTEGER'],
    ['gk_distance', 'DOUBLE'],
    ['gk_off_line', 'DOUBLE'],
    ['is_penalty', 'BOOLEAN'],
    ['outcome', 'VARCHAR'],
    ['is_goal', 'BOOLEAN'],
    ['xg', 'DOUBLE'],
    ['xg_statsbomb', 'DOUBLE'],
    ['key_pass_id', 'VARCHAR'],
    ['end_z', 'DOUBLE'],
    ['end_y', 'DOUBLE'],
    ['one_on_one', 'BOOLEAN'],
    ['follows_dribble', 'BOOLEAN'],
    ['deflected', 'BOOLEAN'],
    ['gk_id', 'INTEGER'],
  ],
  shot_player: [
    ['event_id', 'VARCHAR'],
    ['match_id', 'INTEGER'],
    ['player_id', 'INTEGER'],
    ['x', 'DOUBLE'],
    ['y', 'DOUBLE'],
    ['is_teammate', 'BOOLEAN'],
    ['is_keeper', 'BOOLEAN'],
  ],
  player_match: [
    ['match_id', 'INTEGER'],
    ['player_id', 'INTEGER'],
    ['team_id', 'INTEGER'],
    ['minutes', 'DOUBLE'],
    ['started', 'BOOLEAN'],
    ['position_group', 'VARCHAR'],
    ['start_position', 'VARCHAR'],
  ],
  team_match_formation: [
    ['match_id', 'INTEGER'],
    ['team_id', 'INTEGER'],
    ['formation', 'VARCHAR'],
  ],
  player_match_position: [
    ['match_id', 'INTEGER'],
    ['player_id', 'INTEGER'],
    ['team_id', 'INTEGER'],
    ['position', 'VARCHAR'],
    ['position_group', 'VARCHAR'],
    ['minutes', 'DOUBLE'],
  ],
  substitutions: [
    ['match_id', 'INTEGER'],
    ['team_id', 'INTEGER'],
    ['t_ms', 'BIGINT'],
    ['minute', 'INTEGER'],
    ['player_off', 'INTEGER'],
    ['player_on', 'INTEGER'],
  ],
  matches: [
    ['match_id', 'INTEGER'],
    ['comp_season', 'VARCHAR'],
    ['match_date', 'VARCHAR'],
    ['stage', 'VARCHAR'],
    ['home_team_id', 'INTEGER'],
    ['away_team_id', 'INTEGER'],
    ['home_score', 'INTEGER'],
    ['away_score', 'INTEGER'],
    ['source_last_updated', 'VARCHAR'],
    ['match_week', 'INTEGER'],
  ],
  teams: [
    ['team_id', 'INTEGER'],
    ['comp_season', 'VARCHAR'],
    ['name', 'VARCHAR'],
  ],
  players: [
    ['player_id', 'INTEGER'],
    ['name', 'VARCHAR'],
    ['nickname', 'VARCHAR'],
    ['country', 'VARCHAR'],
  ],
  competitions: [
    ['comp_season', 'VARCHAR'],
    ['competition_id', 'INTEGER'],
    ['season_id', 'INTEGER'],
    ['name', 'VARCHAR'],
    ['season_name', 'VARCHAR'],
    ['kind', 'VARCHAR'],
    ['matches_claimed', 'INTEGER'],
    ['matches_ingested', 'INTEGER'],
  ],
} as const satisfies Record<string, Cols>;

export type ParquetTable = keyof typeof PARQUET_TABLES;

export interface CompetitionRow {
  comp_season: string;
  competition_id: number;
  season_id: number;
  name: string;
  season_name: string;
  kind: string;
  matches_claimed: number;
  matches_ingested: number;
}

const ndjson = (rows: object[]): string =>
  rows.length ? `${rows.map((r) => JSON.stringify(r)).join('\n')}\n` : '';

export class ParquetSink {
  private readonly tmpDir: string;
  private readonly players = new Map<number, object>();
  private readonly teams = new Map<string, object>();
  private readonly compSeasons = new Set<string>();
  private matchRows: object[] = [];

  private readonly parquetDir: string;
  private readonly threads: number | undefined;

  constructor(parquetDir: string, threads?: number) {
    this.parquetDir = parquetDir;
    this.threads = threads;
    this.tmpDir = join(parquetDir, '.tmp');
  }

  /** Starts clean: stale Parquet from an earlier scope must not leak into this build. */
  async begin(): Promise<void> {
    await rm(this.parquetDir, { recursive: true, force: true });
    await mkdir(this.tmpDir, { recursive: true });
    for (const table of Object.keys(PARQUET_TABLES)) await writeFile(this.file(table), '', 'utf8');
  }

  private file(name: string): string {
    return join(this.tmpDir, `${name}.ndjson`);
  }

  async addMatch(data: StdMatchData): Promise<void> {
    const cs = data.match.compSeason;
    if (!this.compSeasons.has(cs)) {
      this.compSeasons.add(cs);
      await writeFile(this.file(`events.${cs}`), '', 'utf8');
    }
    await appendFile(this.file(`events.${cs}`), ndjson(data.events), 'utf8');
    await appendFile(this.file('shots'), ndjson(data.shots), 'utf8');
    await appendFile(this.file('shot_player'), ndjson(data.shotPlayers ?? []), 'utf8');
    await appendFile(this.file('player_match'), ndjson(data.playerMatches), 'utf8');
    await appendFile(this.file('player_match_position'), ndjson(data.spells), 'utf8');
    await appendFile(this.file('substitutions'), ndjson(data.substitutions), 'utf8');
    await appendFile(this.file('team_match_formation'), ndjson(data.formations), 'utf8');
    const m = data.match;
    this.matchRows.push({
      match_id: m.matchId,
      comp_season: cs,
      match_date: m.matchDate,
      stage: m.stage,
      home_team_id: m.homeTeamId,
      away_team_id: m.awayTeamId,
      home_score: m.homeScore,
      away_score: m.awayScore,
      source_last_updated: m.lastUpdated,
      match_week: m.matchWeek ?? null,
    });
    this.teams.set(`${m.homeTeamId}|${cs}`, {
      team_id: m.homeTeamId,
      comp_season: cs,
      name: m.homeTeamName,
    });
    this.teams.set(`${m.awayTeamId}|${cs}`, {
      team_id: m.awayTeamId,
      comp_season: cs,
      name: m.awayTeamName,
    });
    // Matches arrive oldest first, so a later spelling of a name overwrites an earlier one.
    for (const p of data.players) this.players.set(p.player_id, p);
  }

  /** Converts everything to Parquet and removes the NDJSON scratch files. */
  async finish(competitions: CompetitionRow[]): Promise<void> {
    await writeFile(this.file('matches'), ndjson(this.matchRows), 'utf8');
    await writeFile(this.file('teams'), ndjson([...this.teams.values()]), 'utf8');
    await writeFile(this.file('players'), ndjson([...this.players.values()]), 'utf8');
    await writeFile(this.file('competitions'), ndjson(competitions), 'utf8');

    const duck = await openDuck(':memory:', false, this.threads);
    try {
      for (const table of Object.keys(PARQUET_TABLES) as ParquetTable[]) {
        if (table === 'events') {
          for (const cs of this.compSeasons) {
            const dir = join(this.parquetDir, 'events', `comp_season=${cs}`);
            await mkdir(dir, { recursive: true });
            await this.convert(
              duck.conn,
              'events',
              this.file(`events.${cs}`),
              join(dir, 'events.parquet'),
            );
          }
        } else {
          await this.convert(
            duck.conn,
            table,
            this.file(table),
            join(this.parquetDir, `${table}.parquet`),
          );
        }
      }
    } finally {
      duck.close();
      await rm(this.tmpDir, { recursive: true, force: true });
    }
  }

  private async convert(
    conn: Awaited<ReturnType<typeof openDuck>>['conn'],
    table: ParquetTable,
    source: string,
    target: string,
  ): Promise<void> {
    const cols: Cols = PARQUET_TABLES[table];
    const defs = cols.map(([n, t]) => `${n} ${t}`).join(', ');
    const map = cols.map(([n, t]) => `'${n}': '${t}'`).join(', ');
    await conn.run(`CREATE OR REPLACE TABLE scratch (${defs})`);
    if ((await stat(source)).size > 0) {
      await conn.run(
        `INSERT INTO scratch SELECT * FROM read_json(${sqlString(source)}, format = 'newline_delimited', columns = {${map}})`,
      );
    }
    await conn.run(`COPY scratch TO ${sqlString(target)} (FORMAT parquet, COMPRESSION zstd)`);
  }
}
