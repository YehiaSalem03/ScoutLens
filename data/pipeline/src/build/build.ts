/**
 * Build step: Parquet to the read-only DuckDB file the API opens.
 *
 * Design position: the file is built under a temporary name and renamed into place, so
 * the API (which opens it read-only) never sees a half-built database, and a failed
 * build leaves the previous good file untouched. The schema is created from
 * sql/schema.sql first and data is inserted BY NAME, so a column added to a Parquet file
 * without being added to the schema fails loudly instead of landing in the wrong column.
 * xG and xT are applied here, from the files data/ml exports, so the API never loads a
 * model. The player and team metric tables are then computed from the finished events,
 * shots and lineups (player, then ratings, then team: the ratings rate the player figures and
 * position_strength reads both), so the API only ever reads precomputed rows.
 */
import { readFile, rename, rm, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchStamps, sourceManifestSha } from '../sync.ts';
import type { Manifest } from '../sync.ts';
import { NO_MODEL_ID, PIPELINE_VERSION } from '../version.ts';
import { computeDataVersion, tunablesHash } from './data-version.ts';
import { insertCaseStudy, readCaseStudy } from '../case-study/load.ts';
import { applyAgeStateFile } from '../enrich/wikidata-enrich.ts';
import type { AppliedModels } from '../apply-models/index.ts';
import type { PlayerMetricConfig } from '../transforms/player/index.ts';
import { applyXg } from '../apply-models/xg-apply.ts';
import { applyXgot } from '../apply-models/xgot-apply.ts';
import { applyVaep } from '../apply-models/vaep-apply.ts';
import { xtAddedSql } from '../apply-models/xt.ts';
import { applyRoles, exportVectors, rolesIdOf } from '../apply-models/roles.ts';
import type { RolesExport } from '../apply-models/roles.ts';
import { applySimilarity, similarityIdOf } from '../apply-models/similarity.ts';
import { applyPlayerMetrics } from '../transforms/player/index.ts';
import { applyTeamMetrics } from '../transforms/team/index.ts';
import { applyRatings, exportMidfieldStyle, ratingsIdOf } from '../transforms/rating/index.ts';
import { openDuck, rows, sqlString } from './duck.ts';

const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'sql', 'schema.sql');

export interface BuildOptions {
  parquetDir: string;
  duckdbPath: string;
  manifest: Manifest;
  /**
   * The exported models to apply (shots.xg, events.xt_added). Absent = columns stay NULL and
   * both ids stay 'none', which is what the model-free unit tests build.
   */
  models?: AppliedModels;
  /**
   * The exported role centroids (data/ml/exports/roles). Absent = role_id / role_label stay NULL
   * and the build carries no roles id. The player vectors the roles are fitted from are
   * exported next to the Parquet files on every build either way.
   */
  roles?: RolesExport;
  /** FALSE leaves the rating tables empty, as the frozen build does. Absent = ratings are built. */
  ratings?: boolean;
  /** Thresholds of the player transforms. Absent = the shared tunables. */
  playerConfig?: PlayerMetricConfig;
  /** DuckDB workers. Absent = all cores, where sums may differ in the last bits between two builds. */
  threads?: number;
  /** Names settings that differ from the tunables, so they reach data_version. */
  settingsId?: string;
  /** Case study results to load (data/build/case-study.json). Loaded only if scored against this build. */
  caseStudy?: string;
  /** Reviewed Wikidata age mapping to re-apply on every rebuild (absent for fixtures). */
  ageState?: { path: string; scopeName: string };
  now?: () => Date;
  log?: (line: string) => void;
}

export interface BuildResult {
  dataVersion: string;
  duckdbPath: string;
  counts: Record<string, number>;
}

/** Splits the schema script into statements; no statement or string in it contains `;` or `--`. */
export function schemaStatements(sql: string): string[] {
  return sql
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const LOAD_ORDER = [
  'competitions',
  'teams',
  'players',
  'matches',
  'player_match',
  'player_match_position',
  'team_match_formation',
  'substitutions',
  'shots',
  'shot_player',
] as const;

/** The data_version a build with these inputs gets. */
export async function dataVersionOf(
  options: Pick<BuildOptions, 'manifest' | 'models' | 'roles' | 'ratings' | 'settingsId'>,
  caseStudyId?: string,
): Promise<string> {
  return computeDataVersion({
    pipelineVersion: PIPELINE_VERSION,
    matchStamps: matchStamps(options.manifest),
    xgModelId: options.models?.xg.modelId ?? NO_MODEL_ID,
    xtGridId: options.models?.xt.grid_id ?? NO_MODEL_ID,
    rolesId: rolesIdOf(options.roles),
    xgotId: options.models?.xgot.modelId ?? NO_MODEL_ID,
    shrinkageId: options.models?.shrinkage?.model_id ?? NO_MODEL_ID,
    vaepId: options.models?.vaep.modelId ?? NO_MODEL_ID,
    similarityId: similarityIdOf(options.models?.similarity),
    ratingsId: options.ratings === false ? 'none' : ratingsIdOf(options.models?.midfield),
    ...(options.settingsId ? { settingsId: options.settingsId } : {}),
    caseStudyId,
    tunablesHash: await tunablesHash(),
  });
}

export async function buildDuckDb(options: BuildOptions): Promise<BuildResult> {
  const log = options.log ?? (() => {});
  const { parquetDir, duckdbPath, manifest } = options;
  const tmpPath = `${duckdbPath}.building`;
  await mkdir(dirname(duckdbPath), { recursive: true });
  for (const p of [tmpPath, `${tmpPath}.wal`]) await rm(p, { force: true });

  const xgModelId = options.models?.xg.modelId ?? NO_MODEL_ID;
  const xtGridId = options.models?.xt.grid_id ?? NO_MODEL_ID;
  const caseStudy = options.caseStudy
    ? await readCaseStudy(
        options.caseStudy,
        {
          pipeline_version: PIPELINE_VERSION,
          source_manifest_sha: sourceManifestSha(manifest),
          vaep_id: options.models?.vaep.modelId ?? NO_MODEL_ID,
        },
        log,
      )
    : null;
  const dataVersion = await dataVersionOf(options, caseStudy?.case_study_id);

  const duck = await openDuck(tmpPath, false, options.threads);
  const counts: Record<string, number> = {};
  try {
    for (const stmt of schemaStatements(await readFile(SCHEMA_PATH, 'utf8')))
      await duck.conn.run(stmt);
    const pq = (name: string): string => sqlString(join(parquetDir, `${name}.parquet`));

    for (const table of LOAD_ORDER) {
      // VARCHAR dates, timestamps and UUIDs from Parquet are cast by the INSERT into the typed column.
      await duck.conn.run(`INSERT INTO ${table} BY NAME SELECT * FROM read_parquet(${pq(table)})`);
    }
    if (options.ageState) {
      const n = await applyAgeStateFile(
        duck.conn,
        options.ageState.path,
        options.ageState.scopeName,
      );
      if (n > 0) log(`applied ${n} Wikidata birth date(s) from the reviewed mapping`);
    }
    await duck.conn.run(
      `INSERT INTO events BY NAME SELECT * EXCLUDE (comp_season), ${
        options.models ? xtAddedSql(options.models.xt) : 'NULL::DOUBLE'
      } AS xt_added FROM read_parquet(${sqlString(
        join(parquetDir, 'events', '*', '*.parquet'),
      )}, hive_partitioning = true)`,
    );
    if (options.models) {
      const n = await applyXg(duck.conn, options.models.xg);
      log(`applied ${xgModelId} to ${n} shot(s) and ${xtGridId} to events`);
      const nGot = await applyXgot(duck.conn, options.models.xgot);
      log(`applied ${options.models.xgot.modelId} to ${nGot} on-target shot(s)`);
      const nVaep = await applyVaep(duck.conn, options.models.vaep);
      log(`applied ${options.models.vaep.modelId} to ${nVaep} action(s)`);
    }

    const player = await applyPlayerMetrics(
      duck.conn,
      options.playerConfig,
      options.models?.shrinkage,
    );
    if (options.ratings === false) {
      log('ratings: skipped');
    } else {
      const midfield = options.models?.midfield;
      const r = await applyRatings(duck.conn, { midfield, config: options.playerConfig });
      const styles = await exportMidfieldStyle(duck.conn, parquetDir);
      log(
        `ratings ${ratingsIdOf(midfield)}: ${r.ratings} rows, ${r.midfielders} midfielders rated, ${r.betweenRoles} between roles (${styles} midfield styles exported)`,
      );
      if (!midfield)
        log('ratings: no midfield split, so no midfielder is rated. Run python -m ml midfield.');
    }
    const team = await applyTeamMetrics(duck.conn);
    // Same test the player transform used to decide which metrics (and so vector dimensions) exist.
    const [avail] = await rows<{ xg: string; xt: string }>(
      duck.conn,
      `SELECT (SELECT count(xg) FROM shots)::VARCHAR AS xg, (SELECT count(xt_added) FROM events)::VARCHAR AS xt`,
    );
    const available = { xg: Number(avail?.xg ?? 0) > 0, xt: Number(avail?.xt ?? 0) > 0 };
    const vectors = await exportVectors(duck.conn, parquetDir, available);
    if (options.roles) {
      const r = await applyRoles(duck.conn, options.roles, available, log);
      log(
        `roles ${rolesIdOf(options.roles)}: ${r.assigned} player-seasons assigned (${vectors} vectors exported)`,
      );
    } else {
      log(`roles: none applied (${vectors} vectors exported for data/ml/ml/roles)`);
    }
    if (options.models?.similarity) {
      const sim = await applySimilarity(duck.conn, options.models.similarity, available, log);
      log(
        `similarity ${options.models.similarity.similarity_id}: ${sim.whitened} vectors whitened`,
      );
    }
    log(
      `metrics: ${player.playerSeasons} player-seasons, ${player.metricRows} metric rows, ${player.reliabilityRows} reliability rows, ${player.stateMetricRows} game-state rows, ${player.shrunkRows} shrunk rows, ${team.teamMatches} team-matches, ${team.teamSeasons} team-seasons, ${team.positionStrengths} position strengths`,
    );

    if (caseStudy) {
      await insertCaseStudy(duck.conn, caseStudy);
      log(`loaded case study ${caseStudy.case_study_id}`);
    }

    const coverage = manifest.compSeasons.map((c) => ({
      comp_season: c.compSeason,
      claimed: c.claimed,
      listed: c.listed,
      retrieved: c.retrieved,
    }));
    await duck.conn.run(
      `INSERT INTO meta VALUES (${sqlString(dataVersion)}, ${sqlString(
        (options.now ?? (() => new Date()))().toISOString().replace('T', ' ').replace('Z', ''),
      )}, ${sqlString(PIPELINE_VERSION)}, ${sqlString(xgModelId)}, ${sqlString(xtGridId)}, ${sqlString(
        sourceManifestSha(manifest),
      )}, ${sqlString(JSON.stringify(coverage))}, ${sqlString(rolesIdOf(options.roles))})`,
    );

    for (const table of [
      'meta',
      'competitions',
      'teams',
      'players',
      'matches',
      'player_match',
      'team_match_formation',
      'events',
      'shots',
      'shot_player',
      'action_value',
      'substitutions',
      'player_season',
      'player_season_metric',
      'player_vector',
      'heatmap_bins',
      'player_match_metric',
      'metric_reliability',
      'match_state_timeline',
      'player_season_state_metric',
      'player_season_shrunk',
      'team_match',
      'team_season',
      'position_strength',
      'player_rating',
      'player_rating_metric',
      'midfield_style',
      'shot_origin',
      'team_set_piece',
      'team_set_piece_taker',
      'case_study',
      'case_study_pick',
      'case_study_rate',
      'case_study_player',
    ]) {
      const r = await rows<{ n: string }>(duck.conn, `SELECT count(*)::VARCHAR AS n FROM ${table}`);
      counts[table] = Number(r[0]?.n ?? 0);
    }
    await duck.conn.run('CHECKPOINT');
  } finally {
    duck.close();
  }
  await rm(duckdbPath, { force: true });
  await rm(`${duckdbPath}.wal`, { force: true });
  await rename(tmpPath, duckdbPath);
  log(`built ${duckdbPath} data_version=${dataVersion}`);
  return { dataVersion, duckdbPath, counts };
}
