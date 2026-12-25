/**
 * The case study as the pipeline loaded it (docs/case-study/PROTOCOL.md).
 *
 * Design position: no result is computed here. The results are fixed when they are scored, so this only reads the four
 * tables and adds what they leave out: player and team names, metric labels and how many matches fall on each side of
 * the freeze date. A database without results is a
 * normal state (a fixture build, or one made before the case study was run), so it answers 200 with a reason.
 */
import { Inject, Injectable } from '@nestjs/common';
import { metricById, POSITION_GROUPS } from '@scoutlens/shared';
import { DuckDbService, type Db } from '../data/duckdb.service';
import {
  CASE_STUDY_CHECKS,
  CASE_STUDY_PLAYERS,
  CASE_STUDY_RULES,
  CASE_STUDY_VIEWS,
  type CaseStudy,
  type CaseStudyResult,
} from './case-study.schemas';

type Player = CaseStudy['players'][number];
type Pick = CaseStudy['picks'][number];
type Rate = CaseStudy['rates'][number];
type Similar = Player['similar'][number];
type Unlabelled<T> = Omit<T, 'label'>;
type StoredMetricPair = Unlabelled<Similar['shared_strengths'][number]>;

interface StudyRow {
  case_study_id: string;
  freeze_date: string;
  comp_season: string;
  picks_per_group: number;
  min_minutes_before: number;
  min_minutes_after: number;
  hit_percentile: number;
  position_groups: string;
  verdict: string;
  whole_ranking: string;
  scored_against: string;
}

type RateRow = Omit<Rate, 'check' | 'view'> & { check_id: Rate['check']; view_id: Rate['view'] };

type PlayerRow = Omit<
  Player,
  'key' | 'player_name' | 'team_name' | 'key_metrics' | 'also_picked_by' | 'similar' | 'after'
> & {
  player_key: Player['key'];
  key_metrics: string;
  also_picked_by: string;
  similar_players: string;
  after_freeze: string;
};

type AddedLater = 'vaep_danger90' | 'percentile_danger' | 'hit_danger';
/** As stored: results scored before the view with danger stopped existed do not hold its figures. */
type StoredAfter = Omit<Player['after'], AddedLater> & Partial<Player['after']>;

type StoredSimilar = Omit<
  Similar,
  'player_name' | 'team_name' | 'shared_strengths' | 'biggest_difference'
> & {
  shared_strengths: StoredMetricPair[];
  biggest_difference: Unlabelled<NonNullable<Similar['biggest_difference']>> | null;
};

interface Names {
  player: (id: number) => string;
  team: (id: number) => string | null;
}

const unavailable = (reason: string): CaseStudyResult => ({
  available: false,
  reason,
  study: null,
});

const labelled = <T extends { metric_id: string }>(m: T): T & { label: string } => ({
  ...m,
  label: metricById(m.metric_id)?.label ?? m.metric_id,
});

/** Position in a fixed list, for sorting results in the order the protocol lists them. */
const at = (list: readonly string[], value: string): number => list.indexOf(value);

@Injectable()
export class CaseStudyService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get(): Promise<CaseStudyResult> {
    return this.duck.withConnection((db) => this.run(db));
  }

  private async run(db: Db): Promise<CaseStudyResult> {
    const tables = await db.all(
      "SELECT 1 AS n FROM duckdb_tables() WHERE table_name = 'case_study'",
    );
    if (tables.length === 0)
      return unavailable(
        'This database was built before the case study had tables. Rebuild it with `pnpm data:build`.',
      );
    const [study] = await db.all<StudyRow>(
      'SELECT * REPLACE (freeze_date::VARCHAR AS freeze_date) FROM case_study',
    );
    if (!study)
      return unavailable(
        'This database holds no case study results. `pnpm data:case-study` scores the case study and loads them.',
      );

    const names = await this.names(db, study.comp_season);
    return {
      available: true,
      reason: null,
      study: {
        case_study_id: study.case_study_id,
        freeze_date: study.freeze_date,
        comp_season: study.comp_season,
        picks_per_group: study.picks_per_group,
        min_minutes_before: study.min_minutes_before,
        min_minutes_after: study.min_minutes_after,
        hit_percentile: study.hit_percentile,
        matches: await this.matches(db, study.comp_season, study.freeze_date),
        groups: JSON.parse(study.position_groups) as CaseStudy['groups'],
        verdict: JSON.parse(study.verdict) as CaseStudy['verdict'],
        whole_ranking: JSON.parse(study.whole_ranking) as CaseStudy['whole_ranking'],
        rates: await this.rates(db),
        picks: await this.picks(db, names),
        players: await this.players(db, names),
        scored_against: JSON.parse(study.scored_against) as CaseStudy['scored_against'],
      },
    };
  }

  private async matches(
    db: Db,
    compSeason: string,
    freezeDate: string,
  ): Promise<CaseStudy['matches']> {
    const [counted] = await db.all<CaseStudy['matches']>(
      `SELECT count(*) FILTER (WHERE match_date < CAST(? AS DATE))::INTEGER AS "before",
         count(*) FILTER (WHERE match_date >= CAST(? AS DATE))::INTEGER AS "after",
         min(match_date)::VARCHAR AS first_date, max(match_date)::VARCHAR AS last_date
       FROM matches WHERE comp_season = ?`,
      [freezeDate, freezeDate, compSeason],
    );
    return counted!;
  }

  private async names(db: Db, compSeason: string): Promise<Names> {
    const players = await db.all<{ id: number; name: string }>(
      `WITH held AS (
         SELECT player_id FROM case_study_pick
         UNION SELECT player_id FROM case_study_player
         UNION SELECT CAST(unnest(json_extract(similar_players, '$[*].player_id')) AS INTEGER)
           FROM case_study_player
       )
       SELECT p.player_id AS id, COALESCE(NULLIF(trim(p.nickname), ''), p.name) AS name
       FROM players p JOIN held USING (player_id)`,
    );
    const teams = await db.all<{ id: number; name: string }>(
      'SELECT team_id AS id, name FROM teams WHERE comp_season = ?',
      [compSeason],
    );
    const player = new Map(players.map((p) => [p.id, p.name]));
    const team = new Map(teams.map((t) => [t.id, t.name]));
    return {
      player: (id) => player.get(id) ?? `Player ${id}`,
      team: (id) => team.get(id) ?? null,
    };
  }

  private async rates(db: Db): Promise<Rate[]> {
    const found = await db.all<RateRow>('SELECT * FROM case_study_rate');
    return found
      .map(({ check_id, view_id, ...rate }) => ({ check: check_id, view: view_id, ...rate }))
      .sort(
        (a, b) =>
          at(CASE_STUDY_CHECKS, a.check) - at(CASE_STUDY_CHECKS, b.check) ||
          at(CASE_STUDY_VIEWS, a.view) - at(CASE_STUDY_VIEWS, b.view) ||
          at(CASE_STUDY_RULES, a.rule) - at(CASE_STUDY_RULES, b.rule),
      );
  }

  private async picks(db: Db, names: Names): Promise<Pick[]> {
    const found = await db.all<Omit<Pick, 'player_name' | 'team_name'>>(
      'SELECT * FROM case_study_pick',
    );
    return found
      .map((p) => ({
        ...p,
        player_name: names.player(p.player_id),
        team_name: names.team(p.team_id),
      }))
      .sort(
        (a, b) =>
          at(CASE_STUDY_RULES, a.rule) - at(CASE_STUDY_RULES, b.rule) ||
          at(POSITION_GROUPS, a.position_group) - at(POSITION_GROUPS, b.position_group) ||
          a.rank - b.rank,
      );
  }

  private async players(db: Db, names: Names): Promise<Player[]> {
    const found = await db.all<PlayerRow>('SELECT * FROM case_study_player');
    return found
      .map(({ player_key, similar_players, after_freeze, ...row }) => {
        const after = JSON.parse(after_freeze) as StoredAfter;
        return {
          ...row,
          key: player_key,
          player_name: names.player(row.player_id),
          team_name: names.team(row.team_id),
          key_metrics: (JSON.parse(row.key_metrics) as Player['key_metrics']).map(labelled),
          also_picked_by: JSON.parse(row.also_picked_by) as Player['also_picked_by'],
          similar: (JSON.parse(similar_players) as StoredSimilar[]).map((s) => ({
            ...s,
            player_name: names.player(s.player_id),
            team_name: names.team(s.team_id),
            shared_strengths: s.shared_strengths.map(labelled),
            biggest_difference: s.biggest_difference && labelled(s.biggest_difference),
          })),
          after: {
            vaep_danger90: null,
            percentile_danger: null,
            hit_danger: null,
            ...after,
            key_metrics: after.key_metrics.map(labelled),
          },
        };
      })
      .sort((a, b) => at(CASE_STUDY_PLAYERS, a.key) - at(CASE_STUDY_PLAYERS, b.key));
  }
}
