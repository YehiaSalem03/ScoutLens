/**
 * Player profile reads: the header, the dashboard and the pitch cards.
 *
 * One connection per request, one resolved player-season per request. The
 * unit is (player, competition-season) because percentiles exist per competition-season; when
 * the caller names no season the one with most minutes is used and echoed back in the header,
 * so a client never has to guess which season a figure came from. A mid-season transfer
 * collapses to one row (team with most minutes, summed minutes), as in search.
 */
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  displayName,
  MatchWindow,
  TUNABLES,
  type Card,
  type Dashboard,
  type PositionGroupId,
} from '@scoutlens/shared';
import { BallSpeedService } from '../ball-speed/ball-speed.service';
import { DuckDbService, type Db } from '../data/duckdb.service';
import { buildDashboard } from '../cards/build-dashboard';
import { SimilarityService } from '../similarity/similarity.service';
import { PLAYER_BUILDERS } from './builders';
import type { PlayerCtx, PlayerMetricRow, TeamMatch } from './context';
import { buildPitchCard } from './pitch';
import { buildRatingCard, readRatings, type PlayerRating } from './rating-card';
import { readTopActions } from './vaep-card';
import type { TopActionRow } from './vaep-card';
import type { PitchKind, PlayerHeader } from './players.schemas';

interface SeasonRow {
  comp_season: string;
  competition_name: string | null;
  competition_kind: 'league' | 'tournament' | null;
  season_name: string | null;
  team_id: number | null;
  team_name: string | null;
  position_group: PositionGroupId | null;
  role_label: string | null;
  minutes: number;
  matches: number;
  age_at_start: number | null;
}

const SEASONS_SQL = `
  SELECT ps.comp_season, c.name AS competition_name, c.kind AS competition_kind, c.season_name,
         arg_max(ps.team_id, ps.minutes) AS team_id, arg_max(t.name, ps.minutes) AS team_name,
         arg_max(ps.position_group, ps.minutes) AS position_group,
         arg_max(ps.role_label, ps.minutes) AS role_label,
         sum(ps.minutes) AS minutes, sum(ps.matches)::INTEGER AS matches, max(ps.age_at_start) AS age_at_start
  FROM player_season ps
  LEFT JOIN competitions c ON c.comp_season = ps.comp_season
  LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ps.comp_season
  WHERE ps.player_id = ?
  GROUP BY ps.comp_season, c.name, c.kind, c.season_name
  ORDER BY sum(ps.minutes) DESC, ps.comp_season`;

/**
 * Whether the season has published figures: the build's per-90 bar. Below it the build still writes a
 * row for every metric, holding only the total, so the row's presence says nothing.
 */
function reachedMinutesBar(season: SeasonRow): boolean {
  const { minMinutesTournament, minMinutesLeague } = TUNABLES.metrics;
  const bar = season.competition_kind === 'tournament' ? minMinutesTournament : minMinutesLeague;
  return season.minutes >= bar.value;
}

/** Hard cap on the shots one explain_shot call can return. */
export const SHOT_EXPLANATION_LIMIT = 3;

export type ShotPick = 'biggest_chance' | 'biggest_miss' | 'toughest_goal';

const SHOT_PICKS: Record<ShotPick, { where: string; order: string }> = {
  biggest_chance: { where: '', order: 'xg DESC' },
  biggest_miss: { where: 'AND NOT is_goal', order: 'xg DESC' },
  toughest_goal: { where: 'AND is_goal', order: 'xg ASC' },
};

export interface ShotFactorRow {
  f: string;
  label: string;
  v: number | string | null;
  /** Contribution to the log-odds of the shot being a goal, relative to a typical shot. */
  c: number;
}

export interface ShotExplanationRow {
  match_id: number;
  minute: number;
  outcome: string;
  is_goal: boolean;
  xg: number | null;
  xgot: number | null;
  why: ShotFactorRow[] | null;
}

/** `shots.xg_why` is JSON written by the build; anything unreadable is "no explanation", never an error. */
export function parseShotWhy(raw: string | null): ShotFactorRow[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { top?: unknown };
    if (!Array.isArray(parsed.top)) return null;
    return parsed.top.filter(
      (t): t is ShotFactorRow =>
        typeof t === 'object' && t !== null && typeof (t as ShotFactorRow).c === 'number',
    );
  } catch {
    return null;
  }
}

@Injectable()
export class PlayersService {
  private readonly logger = new Logger(PlayersService.name);

  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(SimilarityService) private readonly similarity: SimilarityService,
    @Inject(BallSpeedService) private readonly speeds: BallSpeedService,
  ) {}

  header(playerId: number, comp?: string): Promise<PlayerHeader> {
    return this.duck.withConnection(async (db) => {
      const { player, seasons, season } = await this.resolve(db, playerId, comp);
      return {
        player_id: playerId,
        name: player.name,
        nickname: player.nickname,
        country: player.country,
        comp_season: season.comp_season,
        competition_name: season.competition_name,
        season_name: season.season_name,
        team_id: season.team_id,
        team_name: season.team_name,
        position_group: season.position_group,
        role_label: season.role_label,
        minutes: season.minutes,
        matches: season.matches,
        age_at_start: season.age_at_start,
        age_source: season.age_at_start === null ? null : player.birth_date_source,
        seasons: seasons.map(
          ({ role_label: _r, age_at_start: _a, competition_kind: _k, ...s }) => s,
        ),
      };
    });
  }

  dashboard(playerId: number, comp?: string, preset?: string): Promise<Dashboard> {
    return this.duck.withConnection(async (db) => {
      const { player, season } = await this.resolve(db, playerId, comp);
      const ctx = this.context(db, playerId, displayName(player), season);
      const matches = await ctx.teamMatches();
      return buildDashboard(PLAYER_BUILDERS, ctx, {
        view: 'player',
        window: MatchWindow.resolve(preset ?? 'last_5', matches.length),
        onFailure: (id, error) => this.logger.error(`player card "${id}" failed: ${String(error)}`),
      });
    });
  }

  pitch(playerId: number, kind: PitchKind, comp?: string): Promise<Card> {
    return this.duck.withConnection(async (db) => {
      const { player, season } = await this.resolve(db, playerId, comp);
      const builder = await buildPitchCard(
        this.context(db, playerId, displayName(player), season),
        kind,
      );
      return builder.asSnapshot().toCard();
    });
  }

  /** The rating card alone, for the report; the profile dashboard builds the same one. */
  rating(playerId: number, comp?: string): Promise<Card> {
    return this.duck.withConnection(async (db) => {
      const { player, season } = await this.resolve(db, playerId, comp);
      const builder = await buildRatingCard(
        this.context(db, playerId, displayName(player), season),
      );
      return builder.asSnapshot().toCard();
    });
  }

  /**
   * The player's shots with the reasons behind their xG (`shots.xg_why`), for the explain_shot tool.
   * At most `SHOT_EXPLANATION_LIMIT` rows whatever the caller asks, penalties never (their xG is a
   * constant, not a model output), and `why` is null for a shot the model could not explain.
   */
  shotExplanations(
    playerId: number,
    pick: ShotPick,
    limit: number,
    comp?: string,
  ): Promise<ShotExplanationRow[]> {
    return this.duck.withConnection(async (db) => {
      const { season } = await this.resolve(db, playerId, comp);
      const { where, order } = SHOT_PICKS[pick];
      const rows = await db.all<Omit<ShotExplanationRow, 'why'> & { xg_why: string | null }>(
        `SELECT match_id::INTEGER AS match_id, minute, outcome, is_goal, xg, xgot, xg_why
         FROM shots
         WHERE player_id = ? AND NOT is_penalty AND xg_why IS NOT NULL ${where}
           AND match_id IN (SELECT match_id FROM matches WHERE comp_season = ?)
         ORDER BY ${order}, match_id, minute LIMIT ${Math.min(Math.max(1, Math.trunc(limit)), SHOT_EXPLANATION_LIMIT)}`,
        [playerId, season.comp_season],
      );
      return rows.map(({ xg_why, ...rest }) => ({ ...rest, why: parseShotWhy(xg_why) }));
    });
  }

  /** The player's highest-value actions (VAEP), capped at `player.topActions`, for the top_actions tool. */
  topActions(playerId: number, limit: number, comp?: string): Promise<TopActionRow[]> {
    return this.duck.withConnection(async (db) => {
      const { season } = await this.resolve(db, playerId, comp);
      return readTopActions(db, playerId, season.comp_season, limit);
    });
  }

  private async resolve(db: Db, playerId: number, comp?: string) {
    const [player] = await db.all<{
      name: string;
      nickname: string | null;
      country: string | null;
      birth_date_source: string | null;
    }>('SELECT name, nickname, country, birth_date_source FROM players WHERE player_id = ?', [
      playerId,
    ]);
    const seasons = player ? await db.all<SeasonRow>(SEASONS_SQL, [playerId]) : [];
    if (!player || seasons.length === 0)
      throw new NotFoundException(`No player with id ${playerId}.`);
    const season = comp ? seasons.find((s) => s.comp_season === comp) : seasons[0];
    if (!season) {
      throw new NotFoundException(
        `Player ${playerId} has no minutes in competition-season "${comp}".`,
      );
    }
    return { player, seasons, season: season as SeasonRow };
  }

  private context(db: Db, playerId: number, name: string, season: SeasonRow): PlayerCtx {
    let metrics: Promise<PlayerMetricRow[]> | undefined;
    let estimates: Promise<PlayerMetricRow[]> | undefined;
    let teamMatches: Promise<TeamMatch[]> | undefined;
    let ratings: Promise<PlayerRating[]> | undefined;
    // At the bar, a season row is the published figure and wins over its estimate.
    const unpublishedOnly = reachedMinutesBar(season)
      ? `AND NOT EXISTS (SELECT 1 FROM player_season_metric m WHERE m.comp_season = s.comp_season
                             AND m.player_id = s.player_id AND m.metric_id = s.metric_id)`
      : '';
    return {
      db,
      playerId,
      name,
      compSeason: season.comp_season,
      positionGroup: season.position_group,
      minutes: season.minutes,
      metrics: () =>
        (metrics ??= db.all<PlayerMetricRow>(
          `SELECT m.metric_id, m.total, m.per90, m.percentile, m.pool_size::INTEGER AS pool_size,
                  r.r_half, r.minutes_to_reliable,
                  s.shrunk, s.lo, s.hi, s.pct, s.pct_lo, s.pct_hi
           FROM player_season_metric m
           LEFT JOIN metric_reliability r ON r.comp_season = m.comp_season AND r.metric_id = m.metric_id
           LEFT JOIN player_season_shrunk s ON s.comp_season = m.comp_season
             AND s.player_id = m.player_id AND s.metric_id = m.metric_id
           WHERE m.player_id = ? AND m.comp_season = ?`,
          [playerId, season.comp_season],
        )),
      estimates: () =>
        (estimates ??= db.all<PlayerMetricRow>(
          `SELECT s.metric_id, NULL::DOUBLE AS total, NULL::DOUBLE AS per90, NULL::DOUBLE AS percentile,
                  0::INTEGER AS pool_size, r.r_half, r.minutes_to_reliable,
                  s.shrunk, s.lo, s.hi, s.pct, s.pct_lo, s.pct_hi
           FROM player_season_shrunk s
           LEFT JOIN metric_reliability r ON r.comp_season = s.comp_season AND r.metric_id = s.metric_id
           WHERE s.player_id = ? AND s.comp_season = ? ${unpublishedOnly}`,
          [playerId, season.comp_season],
        )),
      ratings: () => (ratings ??= readRatings(db, playerId, season.comp_season)),
      similar: (limit) => this.similarity.similar(playerId, { comp: season.comp_season, limit }),
      ballSpeed: async () => (await this.speeds.get()).of(season.comp_season, playerId),
      teamMatches: () =>
        (teamMatches ??= db
          .all<{ match_id: string; match_date: string }>(
            `SELECT m.match_id::VARCHAR AS match_id, m.match_date::VARCHAR AS match_date
             FROM matches m
             WHERE m.comp_season = ?
               AND (m.home_team_id IN (SELECT team_id FROM player_season WHERE player_id = ? AND comp_season = ?)
                 OR m.away_team_id IN (SELECT team_id FROM player_season WHERE player_id = ? AND comp_season = ?))
             ORDER BY m.match_date, m.match_id`,
            [season.comp_season, playerId, season.comp_season, playerId, season.comp_season],
          )
          .then((rows) =>
            rows.map((r, i) => ({ matchId: r.match_id, number: i + 1, date: r.match_date })),
          )),
    };
  }
}
