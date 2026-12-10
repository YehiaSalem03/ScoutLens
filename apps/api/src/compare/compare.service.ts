/**
 * Compare: loads 2-3 player-seasons once and builds the compare dashboard from them.
 *
 * Design position: the same isolation as every dashboard (a failing card is named in
 * `failed_charts`, the others render), and the same "echo what was used" rule as the profile:
 * each player is read from the requested competition-season, else the one with most minutes,
 * and the chosen season is in every card's `meta.players`.
 */
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Dashboard, PositionGroupId } from '@scoutlens/shared';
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
import { parseIds } from './compare.schemas';

export const COMPARE_BUILDERS: readonly BuilderDescriptor<CompareCtx>[] = [
  { id: 'radar_overlay', scope: 'snapshot', build: buildRadarOverlay },
  { id: 'metric_table', scope: 'snapshot', build: buildMetricTable },
  { id: 'shot_maps', scope: 'snapshot', build: buildShotMaps },
];

@Injectable()
export class CompareService {
  private readonly logger = new Logger(CompareService.name);

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  compare(idsParam: string, comp?: string): Promise<Dashboard> {
    const ids = parseIds(idsParam);
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('ids must all be different players.');
    return this.duck.withConnection(async (db) => {
      const players: ComparedPlayer[] = [];
      for (const id of ids) players.push(await this.load(db, id, comp));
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

  private async load(db: Db, playerId: number, comp?: string): Promise<ComparedPlayer> {
    const [player] = await db.all<{ name: string }>(
      'SELECT name FROM players WHERE player_id = ?',
      [playerId],
    );
    const seasons = player
      ? await db.all<{
          comp_season: string;
          team_name: string | null;
          position_group: PositionGroupId | null;
          role_label: string | null;
          minutes: number;
        }>(
          `SELECT ps.comp_season, arg_max(t.name, ps.minutes) AS team_name,
                  arg_max(ps.position_group, ps.minutes) AS position_group,
                  arg_max(ps.role_label, ps.minutes) AS role_label, sum(ps.minutes) AS minutes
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
    return {
      playerId,
      name: player.name,
      teamName: season.team_name,
      compSeason: season.comp_season,
      positionGroup: season.position_group,
      roleLabel: season.role_label,
      minutes: season.minutes,
      metrics: new Map(metrics.map((m) => [m.metric_id, m])),
    };
  }
}
