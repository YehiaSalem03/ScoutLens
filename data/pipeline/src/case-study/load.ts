/**
 * The case study results file and the four tables it fills (docs/case-study/PROTOCOL.md).
 *
 * Design position: the results are made once, by `pnpm data:case-study`, against one build. A later build loads
 * them only while it has the same matches, pipeline and VAEP model; otherwise the tables stay empty, so the app
 * never shows figures that no longer describe its data. Player names are not stored: the API joins them.
 */
import { readFile } from 'node:fs/promises';
import type { DuckDBConnection } from '@duckdb/node-api';

/** Written to the build folder, next to the database. */
export const CASE_STUDY_FILE = 'case-study.json';

/** The parts of a build that the results depend on. */
export interface BuiltFrom {
  pipeline_version: string;
  source_manifest_sha: string;
  vaep_id: string;
}

export interface ScoredAgainst extends BuiltFrom {
  frozen_commit: string;
  frozen_data_version: string;
}

type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;

/** What data/ml/ml/casestudy writes; `scored_against` is added by the command. */
export interface CaseStudyFile {
  case_study_id: string;
  freeze_date: string;
  comp_season: string;
  picks_per_group: number;
  min_minutes_before: number;
  min_minutes_after: number;
  hit_percentile: number;
  groups: unknown[];
  verdict: object;
  whole_ranking: object;
  rates: (Row & { check: string; view: string })[];
  picks: (Row & { player_name: string })[];
  players: {
    key: string;
    player_id: number;
    player_name: string;
    position_group: string | null;
    team_id: number;
    minutes_before: number;
    rank: number | null;
    pool_size: number;
    score: number | null;
    found: boolean;
    in_top_3: boolean;
    label: string;
    similar_method: string | null;
    key_metrics: unknown[];
    also_picked_by: string[];
    similar: { player_name: string }[];
    after: object;
  }[];
  scored_against: Partial<ScoredAgainst>;
}

/** The results at `path` if they were scored against `built`; null when there is no file or it is outdated. */
export async function readCaseStudy(
  path: string,
  built: BuiltFrom,
  log: (line: string) => void,
): Promise<CaseStudyFile | null> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  const file = JSON.parse(text) as CaseStudyFile;
  const changed = (Object.keys(built) as (keyof BuiltFrom)[]).filter(
    (key) => file.scored_against?.[key] !== built[key],
  );
  if (changed.length === 0) return file;
  log(
    `warning: ${path} was scored against a different ${changed.join(', ')}, so the case study tables stay empty. Run pnpm data:case-study to score it again.`,
  );
  return null;
}

const literal = (value: Cell): string => {
  if (value === null) return 'NULL';
  return typeof value === 'string' ? `'${value.replaceAll("'", "''")}'` : String(value);
};

async function insert(conn: DuckDBConnection, table: string, row: Row): Promise<void> {
  const columns = Object.keys(row);
  await conn.run(
    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => literal(row[c] ?? null)).join(', ')})`,
  );
}

const json = (value: unknown): string => JSON.stringify(value);

/** `value` without the player's name. */
function unnamed<T extends { player_name: unknown }>(value: T): Omit<T, 'player_name'> {
  const copy: Partial<T> = { ...value };
  delete copy.player_name;
  return copy as Omit<T, 'player_name'>;
}

export async function insertCaseStudy(conn: DuckDBConnection, file: CaseStudyFile): Promise<void> {
  await insert(conn, 'case_study', {
    case_study_id: file.case_study_id,
    freeze_date: file.freeze_date,
    comp_season: file.comp_season,
    picks_per_group: file.picks_per_group,
    min_minutes_before: file.min_minutes_before,
    min_minutes_after: file.min_minutes_after,
    hit_percentile: file.hit_percentile,
    position_groups: json(file.groups),
    verdict: json(file.verdict),
    whole_ranking: json(file.whole_ranking),
    scored_against: json(file.scored_against),
  });
  for (const pick of file.picks) await insert(conn, 'case_study_pick', unnamed(pick) as Row);
  for (const { check, view, ...rate } of file.rates)
    await insert(conn, 'case_study_rate', { check_id: check, view_id: view, ...(rate as Row) });
  for (const player of file.players) {
    const { key, similar, after, key_metrics, also_picked_by, ...plain } = unnamed(player);
    await insert(conn, 'case_study_player', {
      player_key: key,
      ...plain,
      key_metrics: json(key_metrics),
      also_picked_by: json(also_picked_by),
      similar_players: json(similar.map(unnamed)),
      after_freeze: json(after),
    });
  }
}
