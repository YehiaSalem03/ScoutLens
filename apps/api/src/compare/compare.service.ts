/**
 * Compare: loads 2-3 player-seasons once and builds the compare dashboard from them.
 *
 * The same isolation as every dashboard (a failing card is named in
 * `failed_charts`, the others render), and the same "echo what was used" rule as the profile:
 * each player is read from the requested competition-season, else the one with most minutes,
 * and the chosen season is in every card's `meta.players`.
 */
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { displayName, shortName, type Dashboard, type PositionGroupId } from '@scoutlens/shared';
import type { BallSpeed } from '../ball-speed/ball-speed.math';
import { BallSpeedService } from '../ball-speed/ball-speed.service';
import { buildDashboard, type BuilderDescriptor } from '../cards/build-dashboard';
import { DuckDbService, type Db } from '../data/duckdb.service';
import {
  buildMetricTable,
  buildRadarOverlay,
  buildShotMaps,
  type CompareCtx,
  type ComparedPlayer,
  type MetricRow,
} from './compare.cards';
import { buildContextCard, GAME_STATES, type GameState, type PlayerFacts } from './compare.context';
import { parseIds } from './compare.schemas';
import { buildVerdictCard } from './compare.verdict';

export const COMPARE_BUILDERS: readonly BuilderDescriptor<CompareCtx>[] = [
  { id: 'radar_overlay', scope: 'snapshot', build: buildRadarOverlay },
  { id: 'metric_table', scope: 'snapshot', build: buildMetricTable },
  { id: 'shot_maps', scope: 'snapshot', build: buildShotMaps },
  { id: 'compare_verdict', scope: 'snapshot', build: buildVerdictCard },
  { id: 'compare_context', scope: 'snapshot', build: buildContextCard },
];

@Injectable()
export class CompareService {
  private readonly logger = new Logger(CompareService.name);

  constructor(
    @Inject(DuckDbService) private readonly duck: DuckDbService,
    @Inject(BallSpeedService) private readonly ballSpeed: BallSpeedService,
  ) {}

  async compare(idsParam: string, comp?: string): Promise<Dashboard> {
    const ids = parseIds(idsParam);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('ids must all be different players.');
    const speeds = await this.ballSpeed.get();
    return this.duck.withConnection(async (db) => {
      const players: ComparedPlayer[] = [];
      for (const id of ids) players.push(await this.load(db, speeds, id, comp));
      return buildDashboard(
        COMPARE_BUILDERS,
        { db, players },
        {
          view: 'compare',
          onFailure: (id, error) =>
            this.logger.error(`compare card "${id}" failed: ${String(error)}`),
        },
      );
    });
  }

  private async load(
    db: Db,
    speeds: BallSpeed,
    playerId: number,
    comp?: string,
  ): Promise<ComparedPlayer> {
    const [player] = await db.all<{ name: string; nickname: string | null }>(
      'SELECT name, nickname FROM players WHERE player_id = ?',
      [playerId],
    );
    const seasons = player
      ? await db.all<{
          comp_season: string;
          team_id: number | null;
          team_name: string | null;
          position_group: PositionGroupId | null;
          role_label: string | null;
          minutes: number;
          age_at_start: number | null;
        }>(
          `SELECT ps.comp_season, arg_max(ps.team_id, ps.minutes) AS team_id, arg_max(t.name, ps.minutes) AS team_name,
                  arg_max(ps.position_group, ps.minutes) AS position_group,
                  arg_max(ps.role_label, ps.minutes) AS role_label, sum(ps.minutes) AS minutes,
                  max(ps.age_at_start) AS age_at_start
           FROM player_season ps LEFT JOIN teams t ON t.team_id = ps.team_id AND t.comp_season = ps.comp_season
           WHERE ps.player_id = ? GROUP BY ps.comp_season ORDER BY sum(ps.minutes) DESC, ps.comp_season`,
          [playerId],
        )
      : [];
    if (!player || seasons.length === 0)
      throw new NotFoundException(`No player with id ${playerId}.`);
    const season = comp ? seasons.find((s) => s.comp_season === comp) : seasons[0];
    if (!season)
      throw new NotFoundException(
        `Player ${playerId} has no minutes in competition-season "${comp}".`,
      );
    const metrics = await db.all<MetricRow>(
      `SELECT metric_id, total, per90, percentile, pool_size::INTEGER AS pool_size
       FROM player_season_metric WHERE player_id = ? AND comp_season = ?`,
      [playerId, season.comp_season],
    );
    const known = { name: player.name, nickname: player.nickname };
    return {
      playerId,
      name: displayName(known),
      shortName: shortName(known),
      ageAtStart: season.age_at_start,
      facts: await this.facts(db, playerId, season.comp_season, season.team_id),
      teamName: season.team_name,
      compSeason: season.comp_season,
      positionGroup: season.position_group,
      roleLabel: season.role_label,
      minutes: season.minutes,
      metrics: new Map(metrics.map((m) => [m.metric_id, m])),
      speed: speeds.of(season.comp_season, playerId).figure,
    };
  }

  /** Availability and team-role reads for one player-season; every figure is a count the data proves. */
  private async facts(
    db: Db,
    playerId: number,
    compSeason: string,
    teamId: number | null,
  ): Promise<PlayerFacts | undefined> {
    if (teamId === null) return undefined;
    const inComp = 'match_id IN (SELECT m.match_id FROM matches m WHERE m.comp_season = ?)';
    const [matches] = await db.all<{ n: number }>(
      'SELECT count(*)::INTEGER AS n FROM matches WHERE comp_season = ? AND (home_team_id = ? OR away_team_id = ?)',
      [compSeason, teamId, teamId],
    );
    const [apps] = await db.all<{ apps: number; starts: number }>(
      `SELECT count(*) FILTER (WHERE coalesce(minutes, 0) > 0 OR started)::INTEGER AS apps,
              count(*) FILTER (WHERE started)::INTEGER AS starts
       FROM player_match WHERE player_id = ? AND team_id = ? AND ${inComp}`,
      [playerId, teamId, compSeason],
    );
    const [injured] = await db.all<{ n: number }>(
      `SELECT count(*)::INTEGER AS n FROM events
       WHERE type = 'Substitution' AND outcome = 'Injury' AND player_id = ? AND ${inComp}`,
      [playerId, compSeason],
    );
    const [own] = await db.all<{ penalties: number; np_shots: number; npxg: number | null }>(
      `SELECT count(*) FILTER (WHERE is_penalty)::INTEGER AS penalties,
              count(*) FILTER (WHERE NOT is_penalty)::INTEGER AS np_shots,
              sum(xg) FILTER (WHERE NOT is_penalty) AS npxg
       FROM shots WHERE player_id = ? AND team_id = ? AND ${inComp}`,
      [playerId, teamId, compSeason],
    );
    const [team] = await db.all<{ np_shots: number; npxg: number | null }>(
      `SELECT count(*) FILTER (WHERE NOT is_penalty)::INTEGER AS np_shots,
              sum(xg) FILTER (WHERE NOT is_penalty) AS npxg
       FROM shots WHERE team_id = ? AND ${inComp}`,
      [teamId, compSeason],
    );
    const states = await db.all<{
      state: GameState;
      metric_id: string;
      minutes: number;
      per90: number | null;
    }>(
      'SELECT state, metric_id, minutes, per90 FROM player_season_state_metric WHERE comp_season = ? AND player_id = ?',
      [compSeason, playerId],
    );
    const reliability = await db.all<{
      metric_id: string;
      minutes_to_reliable: number | null;
      r_half: number | null;
    }>(
      'SELECT metric_id, minutes_to_reliable, r_half FROM metric_reliability WHERE comp_season = ?',
      [compSeason],
    );

    const state = Object.fromEntries(
      GAME_STATES.map((g) => [g, new Map<string, number | null>()]),
    ) as PlayerFacts['state'];
    const stateMinutes = { winning: 0, drawing: 0, losing: 0 };
    for (const r of states) {
      state[r.state]?.set(r.metric_id, r.per90);
      stateMinutes[r.state] = Math.max(stateMinutes[r.state], r.minutes);
    }
    return {
      teamMatches: matches?.n ?? 0,
      apps: apps?.apps ?? 0,
      starts: apps?.starts ?? 0,
      injurySubs: injured?.n ?? 0,
      penalties: own?.penalties ?? 0,
      npShots: own?.np_shots ?? 0,
      npxg: own?.npxg ?? null,
      teamNpShots: team?.np_shots ?? 0,
      teamNpxg: team?.npxg ?? null,
      state,
      stateMinutes,
      minutesToReliable: new Map(reliability.map((r) => [r.metric_id, r.minutes_to_reliable])),
      rHalf: new Map(reliability.map((r) => [r.metric_id, r.r_half])),
    };
  }
}
