/**
 * Team reads: the league table, the team header and the team dashboard.
 *
 * Design position: one connection per request. The unit is (team, competition-season), as for
 * players; a team in several seasons gets the one with most matches unless `comp` says
 * otherwise, and the chosen season is echoed in the header. The context loads each table once,
 * lazily, so a card that is not built never pays for its query, and one that fails does not
 * stop the others (`buildDashboard` isolates it).
 */
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ARCHETYPES,
  MatchWindow,
  RATINGS,
  TUNABLES,
  keyMetricIds,
  type Dashboard,
  type PositionGroupId,
  type RatingGroupId,
} from '@scoutlens/shared';
import { buildDashboard } from '../cards/build-dashboard';
import { DuckDbService, type Db } from '../data/duckdb.service';
import { poolLabel } from '../players/rating-card';
import { TEAM_BUILDERS } from './builders';
import type {
  PositionRow,
  SetPieceRow,
  SetPieceTotalRow,
  TargetPoolRow,
  TargetRow,
  TeamCtx,
  TeamMatchRow,
  TeamSeasonRow,
} from './context';
import { readSetPieces } from './set-pieces';
import type { LeagueTable, TeamHeader, TeamSetPieces } from './teams.schemas';

const SEASON_COLUMNS = `
  ts.team_id::INTEGER AS team_id, ts.comp_season, ts.matches::INTEGER AS matches, ts.pts::INTEGER AS pts,
  ts.gf::INTEGER AS gf, ts.ga::INTEGER AS ga, ts.own_goals_for::INTEGER AS own_goals_for,
  ts.own_goals_against::INTEGER AS own_goals_against, ts.xg_for, ts.xg_against, ts.xpts, ts.xpts_poisson,
  ts.ppda, ts.field_tilt, ts.directness, ts.npxg_per_shot, ts.xt_for,
  ts.league_rank_pts::INTEGER AS league_rank_pts, ts.league_rank_xg_for::INTEGER AS league_rank_xg_for,
  ts.league_rank_xg_against::INTEGER AS league_rank_xg_against, ts.league_rank_ppda::INTEGER AS league_rank_ppda,
  ts.league_rank_xpts::INTEGER AS league_rank_xpts, ts.league_rank_field_tilt::INTEGER AS league_rank_field_tilt,
  ts.league_rank_directness::INTEGER AS league_rank_directness,
  ts.league_rank_npxg_per_shot::INTEGER AS league_rank_npxg_per_shot,
  ts.league_rank_xt_for::INTEGER AS league_rank_xt_for,
  ts.high_turnovers::INTEGER AS high_turnovers, ts.high_turnover_shots::INTEGER AS high_turnover_shots,
  ts.league_rank_high_turnovers::INTEGER AS league_rank_high_turnovers,
  ts.league_rank_high_turnover_shots::INTEGER AS league_rank_high_turnover_shots`;

const TARGET_COLUMNS = `ps.player_id::INTEGER AS player_id, COALESCE(NULLIF(trim(p.nickname), ''), p.name) AS name, t.name AS team`;

/** One row per player of the competition-season, as the search collapses a transfer. */
const TARGET_SEASON_CTE = `WITH ps AS (
             SELECT player_id, sum(minutes) AS minutes,
                    arg_max(position_group, minutes) AS position_group,
                    arg_max(team_id, minutes) AS team_id,
                    arg_max(role_label, minutes) AS role_label
             FROM player_season WHERE comp_season = ? GROUP BY player_id
           )`;

/** A player with any minutes for the team asking is never a target. */
const NOT_OWN_PLAYER =
  'NOT EXISTS (SELECT 1 FROM player_season own WHERE own.player_id = ps.player_id AND own.comp_season = ? AND own.team_id = ?)';

/** The measures the group's player types weigh or floor. */
function typeMetricIds(group: PositionGroupId): string[] {
  const types = ARCHETYPES.filter((a) => a.position === group);
  return [
    ...new Set(types.flatMap((a) => [...a.weights, ...a.thresholds].map((m) => m.metric_id))),
  ];
}

interface GlancePlayer {
  player_id: number;
  name: string;
  nickname: string | null;
  value: number;
}

interface CompInfo {
  competition_name: string | null;
  season_name: string | null;
  matches_claimed: number | null;
  matches_ingested: number | null;
}

/** The "N matches missing" limit on every figure, or none when the source is complete. */
export function coverageCaveats(info: CompInfo): string[] {
  const { matches_claimed: claimed, matches_ingested: got } = info;
  if (claimed === null || got === null || got >= claimed) return [];
  return [
    `${claimed - got} of ${claimed} matches in this competition-season are missing from the source data, so season figures are partial.`,
  ];
}

@Injectable()
export class TeamsService {
  private readonly logger = new Logger(TeamsService.name);

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  leagueTable(comp?: string): Promise<LeagueTable> {
    return this.duck.withConnection(async (db) => {
      const compSeason = await this.resolveLeague(db, comp);
      const info = await this.compInfo(db, compSeason);
      const rows = await db.all<TeamSeasonRow & { name: string }>(
        `SELECT ${SEASON_COLUMNS}, t.name
         FROM team_season ts JOIN teams t ON t.team_id = ts.team_id AND t.comp_season = ts.comp_season
         WHERE ts.comp_season = ?
         ORDER BY ts.pts DESC, (ts.gf - ts.ga) DESC, ts.gf DESC, t.name`,
        [compSeason],
      );
      return {
        comp_season: compSeason,
        competition_name: info.competition_name,
        season_name: info.season_name,
        teams: rows.length,
        rows: rows.map((r, i) => ({
          rank: i + 1,
          team_id: r.team_id,
          name: r.name,
          matches: r.matches,
          pts: r.pts,
          xpts: r.xpts,
          points_left: r.xpts - r.pts,
          gf: r.gf,
          ga: r.ga,
          gd: r.gf - r.ga,
          xg_for: r.xg_for,
          xg_against: r.xg_against,
          xgd: r.xg_for - r.xg_against,
          high_turnovers_per_match: r.matches > 0 ? r.high_turnovers / r.matches : null,
          style_ranks: {
            xpts: r.league_rank_xpts,
            xg_for: r.league_rank_xg_for,
            xg_against: r.league_rank_xg_against,
            ppda: r.league_rank_ppda,
            field_tilt: r.league_rank_field_tilt,
            directness: r.league_rank_directness,
            npxg_per_shot: r.league_rank_npxg_per_shot,
            xt_for: r.league_rank_xt_for,
          },
        })),
        caveats: coverageCaveats(info),
      };
    });
  }

  header(teamId: number, comp?: string): Promise<TeamHeader> {
    return this.duck.withConnection(async (db) => {
      const { seasons, season } = await this.resolveTeam(db, teamId, comp);
      const info = await this.compInfo(db, season.comp_season);
      const [place] = await db.all<{ rank: number; teams: number }>(
        `SELECT rank, teams FROM (
           SELECT team_id, (row_number() OVER (ORDER BY pts DESC, (gf - ga) DESC, gf DESC, team_id))::INTEGER AS rank,
                  (count(*) OVER ())::INTEGER AS teams
           FROM team_season WHERE comp_season = ?) WHERE team_id = ?`,
        [season.comp_season, teamId],
      );
      return {
        team_id: teamId,
        name: season.name,
        comp_season: season.comp_season,
        competition_name: info.competition_name,
        season_name: info.season_name,
        matches: season.matches,
        rank: place?.rank ?? null,
        teams: place?.teams ?? 0,
        caveats: coverageCaveats(info),
        seasons: seasons.map((s) => ({
          comp_season: s.comp_season,
          competition_name: s.competition_name,
          season_name: s.season_name,
          matches: s.matches,
        })),
        glance: await this.glance(db, teamId, season.comp_season),
      };
    });
  }

  /** The record, goals, chances and the club's top scorer and top assister for the season. */
  private async glance(db: Db, teamId: number, compSeason: string): Promise<TeamHeader['glance']> {
    const [totals] = await db.all<Omit<TeamHeader['glance'], 'top_scorer' | 'top_creator'>>(
      `SELECT count(*) FILTER (WHERE tm.gf > tm.ga)::INTEGER AS wins,
              count(*) FILTER (WHERE tm.gf = tm.ga)::INTEGER AS draws,
              count(*) FILTER (WHERE tm.gf < tm.ga)::INTEGER AS losses,
              coalesce(sum(tm.gf), 0)::INTEGER AS gf, coalesce(sum(tm.ga), 0)::INTEGER AS ga,
              coalesce(sum(tm.xg_for), 0)::DOUBLE AS xg_for, coalesce(sum(tm.xg_against), 0)::DOUBLE AS xg_against
       FROM team_match tm JOIN matches m ON m.match_id = tm.match_id
       WHERE tm.team_id = ? AND m.comp_season = ?`,
      [teamId, compSeason],
    );
    const [scorer] = await db.all<GlancePlayer>(
      `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, count(*)::DOUBLE AS value
       FROM shots s JOIN matches m ON m.match_id = s.match_id JOIN players p ON p.player_id = s.player_id
       WHERE s.team_id = ? AND m.comp_season = ? AND s.is_goal
       GROUP BY p.player_id, p.name, p.nickname
       ORDER BY value DESC, p.name LIMIT 1`,
      [teamId, compSeason],
    );
    const [creator] = await db.all<GlancePlayer>(
      `SELECT p.player_id::INTEGER AS player_id, p.name, p.nickname, sm.total AS value
       FROM player_season ps
       JOIN player_season_metric sm ON sm.comp_season = ps.comp_season AND sm.player_id = ps.player_id AND sm.metric_id = 'assists'
       JOIN players p ON p.player_id = ps.player_id
       WHERE ps.team_id = ? AND ps.comp_season = ? AND sm.total > 0
       ORDER BY sm.total DESC, p.name LIMIT 1`,
      [teamId, compSeason],
    );
    return {
      wins: totals?.wins ?? 0,
      draws: totals?.draws ?? 0,
      losses: totals?.losses ?? 0,
      gf: totals?.gf ?? 0,
      ga: totals?.ga ?? 0,
      xg_for: totals?.xg_for ?? 0,
      xg_against: totals?.xg_against ?? 0,
      top_scorer: scorer ?? null,
      top_creator: creator ?? null,
    };
  }

  dashboard(teamId: number, comp?: string, preset?: string): Promise<Dashboard> {
    return this.duck.withConnection(async (db) => {
      const { season } = await this.resolveTeam(db, teamId, comp);
      const ctx = this.context(db, teamId, season.name, season.comp_season);
      const matches = await ctx.matches();
      const info = await this.compInfo(db, season.comp_season);
      const dashboard = await buildDashboard(TEAM_BUILDERS, ctx, {
        view: 'team',
        window: MatchWindow.resolve(preset ?? 'last_5', matches.length),
        onFailure: (id, error) => this.logger.error(`team card "${id}" failed: ${String(error)}`),
      });
      // A season with missing matches limits every card, so it is stated on each rather than once.
      const caveats = coverageCaveats(info);
      if (caveats.length === 0) return dashboard;
      return {
        ...dashboard,
        charts: dashboard.charts.map((c) => ({ ...c, caveats: [...c.caveats, ...caveats] })),
      };
    });
  }

  setPieces(teamId: number, comp?: string): Promise<TeamSetPieces> {
    return this.duck.withConnection(async (db) => {
      const { season } = await this.resolveTeam(db, teamId, comp);
      return readSetPieces(db, teamId, season.comp_season);
    });
  }

  private async compInfo(db: Db, compSeason: string): Promise<CompInfo> {
    const [info] = await db.all<CompInfo>(
      `SELECT name AS competition_name, season_name, matches_claimed::INTEGER AS matches_claimed,
              matches_ingested::INTEGER AS matches_ingested
       FROM competitions WHERE comp_season = ?`,
      [compSeason],
    );
    return (
      info ?? {
        competition_name: null,
        season_name: null,
        matches_claimed: null,
        matches_ingested: null,
      }
    );
  }

  private async resolveLeague(db: Db, comp?: string): Promise<string> {
    if (comp) {
      const [row] = await db.all<{ n: number }>(
        'SELECT count(*)::INTEGER AS n FROM team_season WHERE comp_season = ?',
        [comp],
      );
      if (!row || row.n === 0)
        throw new NotFoundException(`No teams in competition-season "${comp}".`);
      return comp;
    }
    const [row] = await db.all<{ comp_season: string }>(
      'SELECT comp_season FROM team_season GROUP BY comp_season ORDER BY count(*) DESC, comp_season LIMIT 1',
    );
    if (!row) throw new NotFoundException('No team data in this database.');
    return row.comp_season;
  }

  private async resolveTeam(db: Db, teamId: number, comp?: string) {
    const seasons = await db.all<{
      comp_season: string;
      name: string;
      competition_name: string | null;
      season_name: string | null;
      matches: number;
    }>(
      `SELECT ts.comp_season, t.name, c.name AS competition_name, c.season_name, ts.matches::INTEGER AS matches
       FROM team_season ts
       JOIN teams t ON t.team_id = ts.team_id AND t.comp_season = ts.comp_season
       LEFT JOIN competitions c ON c.comp_season = ts.comp_season
       WHERE ts.team_id = ?
       ORDER BY ts.matches DESC, ts.comp_season`,
      [teamId],
    );
    if (seasons.length === 0) throw new NotFoundException(`No team with id ${teamId}.`);
    const season = comp ? seasons.find((s) => s.comp_season === comp) : seasons[0];
    if (!season)
      throw new NotFoundException(`Team ${teamId} has no matches in competition-season "${comp}".`);
    return { seasons, season };
  }

  private context(db: Db, teamId: number, name: string, compSeason: string): TeamCtx {
    const lazy = <T>(load: () => Promise<T>) => {
      let p: Promise<T> | undefined;
      return () => (p ??= load());
    };
    const memo = new Map<string, Promise<unknown>>();
    const patterns = TUNABLES.teamView.setPiecePlayPatterns.value;
    // Who may be suggested on their ranked metrics.
    const eligible = (group: PositionGroupId, metricIds: readonly string[]) => ({
      sql: TARGET_SEASON_CTE,
      rows: `FROM ps
           JOIN players p ON p.player_id = ps.player_id
           LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ?
           JOIN player_season_metric psm ON psm.comp_season = ? AND psm.player_id = ps.player_id AND psm.metric_id IN (${metricIds.map(() => '?').join(', ')})
           WHERE ps.position_group = ? AND ps.minutes >= ?
             AND ${NOT_OWN_PLAYER}`,
      params: [
        compSeason,
        compSeason,
        compSeason,
        ...metricIds,
        group,
        TUNABLES.metrics.minMinutesLeague.value,
        compSeason,
        teamId,
      ],
    });
    return {
      teamId,
      name,
      compSeason,
      season: lazy(async () => {
        const [row] = await db.all<TeamSeasonRow>(
          `SELECT ${SEASON_COLUMNS} FROM team_season ts WHERE ts.team_id = ? AND ts.comp_season = ?`,
          [teamId, compSeason],
        );
        if (!row)
          throw new NotFoundException(`No season row for team ${teamId} in "${compSeason}".`);
        return row;
      }),
      leagueSize: lazy(async () => {
        const [row] = await db.all<{ n: number }>(
          'SELECT count(*)::INTEGER AS n FROM team_season WHERE comp_season = ?',
          [compSeason],
        );
        return row?.n ?? 0;
      }),
      matches: lazy(async () => {
        const rows = await db.all<Omit<TeamMatchRow, 'number'>>(
          `SELECT tm.match_id::VARCHAR AS match_id, m.match_date::VARCHAR AS date, tm.opp_id::INTEGER AS opponent_id,
                  o.name AS opponent, (m.home_team_id = tm.team_id) AS home, tm.gf::INTEGER AS gf, tm.ga::INTEGER AS ga,
                  tm.xg_for, tm.xg_against, tm.pts::INTEGER AS pts, tm.xpts
           FROM team_match tm
           JOIN matches m ON m.match_id = tm.match_id
           LEFT JOIN teams o ON o.team_id = tm.opp_id AND o.comp_season = m.comp_season
           WHERE tm.team_id = ? AND m.comp_season = ?
           ORDER BY m.match_date, tm.match_id`,
          [teamId, compSeason],
        );
        return rows.map((r, i) => ({ ...r, number: i + 1 }));
      }),
      positions: lazy(() =>
        db.all<PositionRow>(
          `SELECT position_group, weighted_percentile, minutes FROM position_strength
           WHERE team_id = ? AND comp_season = ? ORDER BY position_group`,
          [teamId, compSeason],
        ),
      ),
      setPiece: lazy(async () => {
        const marks = patterns.map(() => '?').join(', ');
        const [row] = await db.all<SetPieceRow>(
          `SELECT coalesce(sum(s.xg) FILTER (WHERE e.play_pattern IN (${marks})), 0) AS set_piece_xg,
                  coalesce(sum(s.xg), 0) AS total_xg
           FROM shots s
           JOIN matches m ON m.match_id = s.match_id
           JOIN events e ON e.event_id = s.event_id
           WHERE s.team_id = ? AND m.comp_season = ? AND NOT s.is_penalty AND s.xg IS NOT NULL`,
          [...patterns, teamId, compSeason],
        );
        return row ?? { set_piece_xg: 0, total_xg: 0 };
      }),
      setPieceTotals: lazy(() =>
        db.all<SetPieceTotalRow>(
          `SELECT side, origin, restarts, shots, goals, xg, goals_lo, goals_hi,
                  rank_shots, rank_shots_lo, rank_shots_hi, rank_xg, rank_xg_lo, rank_xg_hi
           FROM team_set_piece WHERE team_id = ? AND comp_season = ?`,
          [teamId, compSeason],
        ),
      ),
      targets: async (group, limit) => {
        const metricIds = keyMetricIds(group);
        if (metricIds.length === 0 || limit <= 0) return [];
        const from = eligible(group, metricIds);
        return db.all<TargetRow>(
          `${from.sql}
           SELECT ${TARGET_COLUMNS},
                  avg(psm.percentile) AS weighted_percentile, ps.minutes, ps.role_label
           ${from.rows}
           GROUP BY ps.player_id, p.name, p.nickname, t.name, ps.minutes, ps.role_label
           HAVING avg(psm.percentile) IS NOT NULL
           ORDER BY weighted_percentile DESC, ps.minutes DESC, ps.player_id
           LIMIT ${Math.trunc(limit)}`,
          from.params,
        );
      },
      ratingPools: lazy(async () => {
        const rows = await db.all<{ rating_group: RatingGroupId; n: number }>(
          `SELECT rating_group, count(*)::INTEGER AS n FROM player_rating
           WHERE comp_season = ? AND is_primary GROUP BY rating_group`,
          [compSeason],
        );
        return Object.fromEntries(rows.map((r) => [r.rating_group, r.n]));
      }),
      // A player between roles has a row in both midfield groups, so can be on both lists.
      ratingTargets: async (group, limit) => {
        if (limit <= 0) return [];
        const rows = await db.all<TargetRow & { pool_size: number }>(
          `${TARGET_SEASON_CTE}
           SELECT ${TARGET_COLUMNS}, r.score AS weighted_percentile, ps.minutes, ps.role_label,
                  (SELECT count(*)::INTEGER FROM player_rating x
                   WHERE x.comp_season = r.comp_season AND x.rating_group = r.rating_group
                     AND x.is_primary) AS pool_size
           FROM ps
           JOIN player_rating r ON r.comp_season = ? AND r.player_id = ps.player_id AND r.rating_group = ?
           JOIN players p ON p.player_id = ps.player_id
           LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ?
           WHERE ps.position_group = ? AND ps.minutes >= ? AND ${NOT_OWN_PLAYER}
           ORDER BY r.score DESC, ps.minutes DESC, ps.player_id
           LIMIT ${Math.trunc(limit)}`,
          [
            compSeason,
            compSeason,
            group,
            compSeason,
            RATINGS[group].positionGroup,
            TUNABLES.metrics.minMinutesLeague.value,
            compSeason,
            teamId,
          ],
        );
        return rows.map((r) => {
          const pool = poolLabel(group, r.pool_size);
          return {
            ...r,
            rating_group: group,
            rating_label: RATINGS[group].label,
            pool_label: pool,
            pool_note: `rated among ${pool}`,
          };
        });
      },
      targetRule: TUNABLES.actions.targetRule.value,
      targetPool: async (group) => {
        const metricIds = typeMetricIds(group);
        if (metricIds.length === 0) return [];
        const from = eligible(group, metricIds);
        const rows = await db.all<
          Omit<TargetPoolRow, 'percentiles'> & { metric_id: string; percentile: number | null }
        >(
          `${from.sql}
           SELECT ${TARGET_COLUMNS}, ps.minutes, ps.role_label, psm.metric_id, psm.percentile
           ${from.rows}
           ORDER BY ps.player_id`,
          from.params,
        );
        const pool = new Map<number, TargetPoolRow>();
        for (const { metric_id, percentile, ...player } of rows) {
          const held = pool.get(player.player_id) ?? { ...player, percentiles: {} };
          pool.set(player.player_id, {
            ...held,
            percentiles: { ...held.percentiles, [metric_id]: percentile },
          });
        }
        return [...pool.values()];
      },
      memo: <T>(key: string, make: () => Promise<T>): Promise<T> => {
        if (!memo.has(key)) memo.set(key, make());
        return memo.get(key) as Promise<T>;
      },
    };
  }
}
