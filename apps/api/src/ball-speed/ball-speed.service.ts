/**
 * Speed on the ball, worked out from the events the first time it is asked for and then kept: the
 * database is read-only, so it cannot change under a running process, and nothing is written back,
 * so no data version moves. The definition is in @scoutlens/shared (BALL_SPEED). The speeds
 * themselves never leave this folder, and are never logged.
 */
import { Inject, Injectable } from '@nestjs/common';
import { BALL_SPEED } from '@scoutlens/shared';
import { DuckDbService } from '../data/duckdb.service';
import { rankSpeeds, type BallSpeed, type SpeedRow } from './ball-speed.math';

const { metresPerX, metresPerY, minCarryMetres, minCarrySeconds, quantile } = BALL_SPEED;
const { minHalfCarries } = BALL_SPEED;

const halfFigure = (half: 0 | 1) =>
  `CASE WHEN count(*) FILTER (WHERE p.half = ${half}) >= ${minHalfCarries}
        THEN quantile_cont(c.speed, ${quantile}) FILTER (WHERE p.half = ${half}) END`;

/** Halves are by the player's own match number, as the pipeline's reliability splits them. */
const SPEED_SQL = `
  WITH stepped AS (
    SELECT match_id, player_id, type, t_ms, x, y, end_x, end_y,
           lead(t_ms) OVER (PARTITION BY match_id, period ORDER BY idx) AS next_ms
    FROM events
  ), carries AS (
    SELECT match_id, player_id,
           sqrt(((end_x - x) * ${metresPerX}) ^ 2 + ((end_y - y) * ${metresPerY}) ^ 2) AS metres,
           (next_ms - t_ms) / 1000.0 AS seconds
    FROM stepped WHERE type = 'Carry'
  ), counted AS (
    SELECT m.comp_season, c.match_id, c.player_id, c.metres / c.seconds AS speed
    FROM carries c JOIN matches m ON m.match_id = c.match_id
    WHERE c.seconds >= ${minCarrySeconds} AND c.metres >= ${minCarryMetres}
  ), played AS (
    SELECT m.comp_season, pm.match_id, pm.player_id,
           (row_number() OVER (PARTITION BY m.comp_season, pm.player_id
                               ORDER BY m.match_date, pm.match_id) - 1) % 2 AS half
    FROM player_match pm JOIN matches m ON m.match_id = pm.match_id
    WHERE pm.minutes > 0
  )
  SELECT c.comp_season, c.player_id::INTEGER AS player_id, v.position_group,
         count(*)::INTEGER AS runs, quantile_cont(c.speed, ${quantile}) AS figure,
         ${halfFigure(0)} AS first, ${halfFigure(1)} AS second
  FROM counted c
  LEFT JOIN played p ON p.comp_season = c.comp_season AND p.match_id = c.match_id AND p.player_id = c.player_id
  LEFT JOIN player_vector v ON v.comp_season = c.comp_season AND v.player_id = c.player_id
  GROUP BY c.comp_season, c.player_id, v.position_group
  ORDER BY c.comp_season, c.player_id`;

@Injectable()
export class BallSpeedService {
  private cached: Promise<BallSpeed> | undefined;

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get(): Promise<BallSpeed> {
    if (!this.cached) {
      this.cached = this.duck.withConnection(async (db) =>
        rankSpeeds(await db.all<SpeedRow>(SPEED_SQL), BALL_SPEED.minCarries),
      );
      // A failed read is tried again on the next call, not kept.
      this.cached.catch(() => {
        this.cached = undefined;
      });
    }
    return this.cached;
  }
}
