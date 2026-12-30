/**
 * Match list and match detail: the replay picker and the replay header.
 *
 * Metadata only (teams, score, lineups, substitutions). Event-level data lives
 * behind the replay stream, which is the part the REPLAY_ENABLED switch turns off, so the list
 * endpoints stay useful when the stream is off.
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { formationLabel } from '@scoutlens/shared';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';
import { DuckDbService, type Db } from '../data/duckdb.service';
import type {
  HardestGoal,
  MatchDetail,
  MatchOutcome,
  MatchStats,
  MatchSummary,
} from './matches.schemas';
import { buildMatchStats } from './match-stats';

/** A picker, not an export (no bulk endpoints, ADR 0007); a league season is 380 matches. */
const MAX_MATCHES = 400;

interface SummaryRow {
  match_id: number;
  comp_season: string;
  match_date: string;
  stage: string | null;
  match_week: number | null;
  home_team_id: number;
  home_name: string | null;
  away_team_id: number;
  away_name: string | null;
  home_score: number | null;
  away_score: number | null;
}

const SUMMARY_SQL = `
  SELECT m.match_id, m.comp_season, CAST(m.match_date AS VARCHAR) AS match_date, m.stage, m.match_week::INTEGER AS match_week,
    m.home_team_id, th.name AS home_name, m.away_team_id, ta.name AS away_name, m.home_score, m.away_score
  FROM matches m
  LEFT JOIN teams th ON th.team_id = m.home_team_id AND th.comp_season = m.comp_season
  LEFT JOIN teams ta ON ta.team_id = m.away_team_id AND ta.comp_season = m.comp_season`;

function toSummary(r: SummaryRow): MatchSummary {
  return {
    match_id: r.match_id,
    comp_season: r.comp_season,
    match_date: r.match_date,
    stage: r.stage,
    match_week: r.match_week,
    home: { team_id: r.home_team_id, name: r.home_name ?? `Team ${r.home_team_id}` },
    away: { team_id: r.away_team_id, name: r.away_name ?? `Team ${r.away_team_id}` },
    home_score: r.home_score,
    away_score: r.away_score,
  };
}

@Injectable()
export class MatchesService {
  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(APP_CONFIG) private readonly env: Env,
  ) {}

  list(comp?: string, team?: number): Promise<MatchSummary[]> {
    return this.duck.withConnection(async (db) => {
      const compSeason = await this.resolveComp(db, comp);
      if (!compSeason) return [];
      const rows = await db.all<SummaryRow>(
        `${SUMMARY_SQL}
         WHERE m.comp_season = ? AND (? IS NULL OR m.home_team_id = ? OR m.away_team_id = ?)
         ORDER BY m.match_date DESC, m.match_id DESC LIMIT ${MAX_MATCHES}`,
        [compSeason, team ?? null, team ?? null, team ?? null],
      );
      return rows.map(toSummary);
    });
  }

  /** A home side's chances are its `team_match` row; the away side's are the same three, turned. */
  outcomes(comp?: string): Promise<MatchOutcome[]> {
    return this.duck.withConnection(async (db) => {
      const compSeason = await this.resolveComp(db, comp);
      if (!compSeason) return [];
      return db.all<MatchOutcome>(
        `SELECT m.match_id, m.home_team_id, m.away_team_id,
           tm.p_win AS p_home, tm.p_draw AS p_draw, tm.p_loss AS p_away
         FROM matches m
         LEFT JOIN team_match tm ON tm.match_id = m.match_id AND tm.team_id = m.home_team_id
         WHERE m.comp_season = ?
         ORDER BY m.match_id LIMIT ${MAX_MATCHES}`,
        [compSeason],
      );
    });
  }

  /**
   * One query over the shots, because reading every match's moments to find it takes seconds. A
   * moment's id is its goal's event idx, so the answer links straight to the replay.
   */
  hardestGoal(teamId: number, comp?: string): Promise<HardestGoal> {
    return this.duck.withConnection(async (db) => {
      const compSeason = await this.resolveComp(db, comp);
      if (!compSeason) return { goal: null };
      const [row] = await db.all<
        SummaryRow & {
          moment_id: number;
          minute: number;
          xg: number;
          player_id: number;
          player_name: string | null;
        }
      >(
        `WITH goal AS (
           SELECT s.match_id, e.idx::INTEGER AS moment_id, s.minute::INTEGER AS minute, s.xg,
             s.player_id, coalesce(nullif(trim(p.nickname), ''), p.name) AS player_name
           FROM shots s
           JOIN events e ON e.event_id = s.event_id
           LEFT JOIN players p ON p.player_id = s.player_id
           WHERE s.team_id = ? AND s.is_goal AND s.xg IS NOT NULL AND e.period <= 4
             AND NOT coalesce(s.is_penalty, FALSE)
         )
         SELECT x.*, goal.moment_id, goal.minute, goal.xg, goal.player_id, goal.player_name
         FROM (${SUMMARY_SQL} WHERE m.comp_season = ?) x
         JOIN goal ON goal.match_id = x.match_id
         ORDER BY goal.xg, x.match_date, goal.moment_id LIMIT 1`,
        [teamId, compSeason],
      );
      if (!row) return { goal: null };
      const match = toSummary(row);
      return {
        goal: {
          match_id: row.match_id,
          moment_id: row.moment_id,
          match_date: row.match_date,
          minute: row.minute,
          xg: row.xg,
          player: { player_id: row.player_id, name: row.player_name ?? `Player ${row.player_id}` },
          opponent: match.home.team_id === teamId ? match.away : match.home,
          replay_enabled: this.env.REPLAY_ENABLED,
        },
      };
    });
  }

  detail(matchId: number): Promise<MatchDetail> {
    return this.duck.withConnection(async (db) => {
      const [row] = await db.all<SummaryRow>(`${SUMMARY_SQL} WHERE m.match_id = ?`, [matchId]);
      if (!row) throw new NotFoundException(`No match with id ${matchId}.`);

      const [info] = await db.all<{ name: string | null; season_name: string | null }>(
        'SELECT name, season_name FROM competitions WHERE comp_season = ?',
        [row.comp_season],
      );
      const [end] = await db.all<{ t: number | null }>(
        'SELECT max(t_ms)::DOUBLE AS t FROM events WHERE match_id = ? AND period <= 4',
        [matchId],
      );
      const players = await db.all<{
        player_id: number;
        team_id: number;
        name: string | null;
        nickname: string | null;
        started: boolean;
        minutes: number | null;
        position_group: MatchDetail['lineups']['home'][number]['position_group'];
        position: string | null;
      }>(
        `SELECT pm.player_id, pm.team_id, p.name, p.nickname, pm.started, pm.minutes, pm.position_group,
                coalesce(pm.start_position, first_spell.position) AS position
         FROM player_match pm
         LEFT JOIN players p ON p.player_id = pm.player_id
         LEFT JOIN (
           SELECT player_id, team_id, arg_min(position, rowid) AS position
           FROM player_match_position WHERE match_id = ? GROUP BY player_id, team_id
         ) first_spell ON first_spell.player_id = pm.player_id AND first_spell.team_id = pm.team_id
         WHERE pm.match_id = ?
         ORDER BY pm.started DESC, pm.minutes DESC NULLS LAST, p.name`,
        [matchId, matchId],
      );
      const formations = await db.all<{ team_id: number; formation: string }>(
        'SELECT team_id, formation FROM team_match_formation WHERE match_id = ?',
        [matchId],
      );
      const formationOf = (teamId: number): string | null => {
        const f = formations.find((x) => x.team_id === teamId)?.formation;
        return f ? formationLabel(f) : null;
      };
      const subs = await db.all<{
        team_id: number;
        t_ms: string;
        minute: number;
        player_off: number;
        player_on: number;
      }>(
        'SELECT team_id, t_ms, minute, player_off, player_on FROM substitutions WHERE match_id = ? ORDER BY t_ms',
        [matchId],
      );

      const names = new Map(
        players.map((p) => [p.player_id, { name: p.name, nickname: p.nickname }]),
      );
      const lineup = (teamId: number) =>
        players
          .filter((p) => p.team_id === teamId)
          .map((p) => ({
            player_id: p.player_id,
            name: p.name ?? `Player ${p.player_id}`,
            nickname: p.nickname,
            started: p.started,
            minutes: p.minutes,
            position_group: p.position_group,
            position: p.position,
          }));
      const ref = (id: number) => ({
        player_id: id,
        name: names.get(id)?.name ?? null,
        nickname: names.get(id)?.nickname ?? null,
      });

      return {
        ...toSummary(row),
        competition_name: info?.name ?? null,
        season_name: info?.season_name ?? null,
        duration_ms: end?.t ?? 0,
        lineups: { home: lineup(row.home_team_id), away: lineup(row.away_team_id) },
        formations: { home: formationOf(row.home_team_id), away: formationOf(row.away_team_id) },
        substitutions: subs.map((s) => ({
          team_id: s.team_id,
          side: s.team_id === row.home_team_id ? ('home' as const) : ('away' as const),
          minute: s.minute,
          t_ms: Number(s.t_ms),
          player_off: ref(s.player_off),
          player_on: ref(s.player_on),
        })),
        replay_enabled: this.env.REPLAY_ENABLED,
      };
    });
  }

  /** Full-time team and player figures, computed from the whole match. */
  stats(matchId: number): Promise<MatchStats> {
    return this.duck.withConnection((db) => buildMatchStats(db, matchId));
  }

  private async resolveComp(db: Db, comp?: string): Promise<string | undefined> {
    if (comp) {
      const [row] = await db.all<{ n: number }>(
        'SELECT count(*)::INTEGER AS n FROM matches WHERE comp_season = ?',
        [comp],
      );
      if (!row || row.n === 0)
        throw new NotFoundException(`No matches in competition-season "${comp}".`);
      return comp;
    }
    const [row] = await db.all<{ comp_season: string }>(
      'SELECT comp_season FROM matches GROUP BY comp_season ORDER BY count(*) DESC, comp_season LIMIT 1',
    );
    return row?.comp_season;
  }
}
