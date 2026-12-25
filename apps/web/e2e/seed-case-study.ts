/**
 * Writes the invented case study (test/case-study.ts) into the fixture database, which holds no
 * results of its own. Playwright runs it after building that database.
 *
 * Design position: it fills `data/build/fixture-a` and nothing else, so an invented result can
 * never land in a real build. Node runs this file as it is, hence the `.ts` import and DuckDB
 * loaded from the pipeline package, as scripts/compare-db.mjs does.
 */
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CaseStudy } from '@/lib/api';
import { makeCaseStudy, type RosterPlayer } from '../test/case-study.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const FIXTURE_DB = join(ROOT, 'data', 'build', 'fixture-a', 'scoutlens.duckdb');

const real = (path: string): string => (existsSync(path) ? realpathSync(path) : resolve(path));

function assertFixture(path: string): void {
  const target = real(path);
  if (target !== real(FIXTURE_DB) || basename(dirname(target)) !== 'fixture-a')
    throw new Error(`refusing to seed ${path}: only ${FIXTURE_DB} may be filled`);
}

const text = (s: string): string => `'${s.replaceAll("'", "''")}'`;

function literal(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string') return text(value);
  if (typeof value === 'object') return text(JSON.stringify(value));
  return String(value);
}

const row = (...values: unknown[]): string => `(${values.map(literal).join(', ')})`;

/** The tables as the pipeline loads them: no names and no labels, which the API adds. */
function inserts(study: CaseStudy): string[] {
  const bare = <T extends { label: string }>({ label: _label, ...rest }: T) => rest;
  return [
    `INSERT INTO case_study VALUES ${row(
      study.case_study_id,
      study.freeze_date,
      study.comp_season,
      study.picks_per_group,
      study.min_minutes_before,
      study.min_minutes_after,
      study.hit_percentile,
      study.groups,
      study.verdict,
      study.whole_ranking,
      study.scored_against,
    )}`,
    `INSERT INTO case_study_pick VALUES ${study.picks
      .map((p) =>
        row(
          p.rule,
          p.position_group,
          p.rank,
          p.player_id,
          p.team_id,
          p.score,
          p.minutes_before,
          p.minutes_after,
          p.barely_played,
          p.counted,
          p.vaep90,
          p.percentile,
          p.hit,
          p.vaep_no_shots90,
          p.percentile_no_shots,
          p.hit_no_shots,
          p.vaep_danger90,
          p.percentile_danger,
          p.hit_danger,
          p.gk_goals_prevented90,
        ),
      )
      .join(', ')}`,
    `INSERT INTO case_study_rate VALUES ${study.rates
      .map((r) =>
        row(
          r.check,
          r.view,
          r.rule,
          r.picks,
          r.hits,
          r.rate,
          r.lo,
          r.hi,
          r.random_p,
          r.minus_goals_assists,
          r.minus_goals_assists_lo,
          r.minus_goals_assists_hi,
          r.minus_most_minutes,
          r.minus_most_minutes_lo,
          r.minus_most_minutes_hi,
        ),
      )
      .join(', ')}`,
    `INSERT INTO case_study_player VALUES ${study.players
      .map((p) =>
        row(
          p.key,
          p.player_id,
          p.position_group,
          p.team_id,
          p.minutes_before,
          p.rank,
          p.pool_size,
          p.score,
          p.found,
          p.in_top_3,
          p.label,
          p.similar_method,
          p.key_metrics.map(bare),
          p.also_picked_by,
          p.similar.map(({ player_name: _player, team_name: _team, ...s }) => ({
            ...s,
            shared_strengths: s.shared_strengths.map(bare),
            biggest_difference: s.biggest_difference && bare(s.biggest_difference),
          })),
          { ...p.after, key_metrics: p.after.key_metrics.map(bare) },
        ),
      )
      .join(', ')}`,
  ];
}

export async function seedCaseStudy(path: string = FIXTURE_DB): Promise<void> {
  assertFixture(path);
  const require = createRequire(join(ROOT, 'data', 'pipeline', 'package.json'));
  const { DuckDBInstance } = require('@duckdb/node-api');
  const instance = await DuckDBInstance.create(path);
  const conn = await instance.connect();
  const all = async (sql: string) => (await conn.runAndReadAll(sql)).getRowObjectsJson();
  try {
    const [season] = await all(
      // The day after the first match, so there are matches on both sides of the freeze.
      `SELECT comp_season, (min(match_date) + 1)::VARCHAR AS freeze_date
       FROM matches GROUP BY comp_season ORDER BY comp_season LIMIT 1`,
    );
    const roster = (await all(
      `SELECT p.player_id, COALESCE(NULLIF(trim(p.nickname), ''), p.name) AS player_name,
         s.team_id, t.name AS team_name
       FROM player_season s
       JOIN players p USING (player_id)
       JOIN teams t USING (team_id, comp_season)
       WHERE s.comp_season = ${text(season.comp_season)}
       ORDER BY p.player_id`,
    )) as RosterPlayer[];
    const study = makeCaseStudy({
      roster,
      compSeason: season.comp_season,
      freezeDate: season.freeze_date,
    });
    for (const table of ['case_study', 'case_study_pick', 'case_study_rate', 'case_study_player'])
      await conn.run(`DELETE FROM ${table}`);
    for (const statement of inserts(study)) await conn.run(statement);
    await conn.run('CHECKPOINT');
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await seedCaseStudy(process.argv[2]);
