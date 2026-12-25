/**
 * Moment data access: reads one match and hands its rows to `buildMoments`.
 *
 * Design position: coordinates come from `events` and `shot_player`, both in the acting team's
 * frame, so every move is drawn attacking the same way. Never `events_home_frame`.
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DuckDbService } from '../data/duckdb.service';
import { buildMoments, type PositionRow } from './build';
import type { MomentEvent } from './classify';
import type { MatchMoments } from './moments.schemas';

const NAME_SQL = `COALESCE(NULLIF(trim(p.nickname), ''), p.name)`;

@Injectable()
export class MomentsService {
  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  forMatch(matchId: number): Promise<MatchMoments> {
    return this.duck.withConnection(async (db) => {
      const [match] = await db.all<{ home_team_id: number }>(
        'SELECT home_team_id FROM matches WHERE match_id = ?',
        [matchId],
      );
      if (!match) throw new NotFoundException(`No match with id ${matchId}.`);

      const events = await db.all<MomentEvent>(
        `SELECT e.idx::INTEGER AS idx, e.period::INTEGER AS period, e.minute::INTEGER AS minute,
           e.second::INTEGER AS second, e.t_ms::DOUBLE AS t_ms, e.team_id, e.player_id,
           ${NAME_SQL} AS player_name, e.possession::INTEGER AS possession, e.play_pattern, e.type,
           e.outcome, e.x, e.y, e.end_x, e.end_y, e.pass_type, e.pass_cross, e.pass_technique,
           e.duel_type, e.gk_type, e.xt_added, s.shot_type, s.is_penalty, s.is_goal, s.xg, o.origin
         FROM events e
         LEFT JOIN players p ON p.player_id = e.player_id
         LEFT JOIN shots s ON s.event_id = e.event_id
         LEFT JOIN shot_origin o ON o.event_id = e.event_id
         WHERE e.match_id = ? AND e.period <= 4
         ORDER BY e.idx`,
        [matchId],
      );
      const positions = await db.all<PositionRow>(
        `SELECT e.idx::INTEGER AS idx, sp.player_id, ${NAME_SQL} AS player_name, sp.x, sp.y,
           sp.is_teammate, sp.is_keeper
         FROM shot_player sp
         JOIN events e ON e.event_id = sp.event_id
         LEFT JOIN players p ON p.player_id = sp.player_id
         WHERE sp.match_id = ?
         ORDER BY e.idx, sp.is_teammate DESC, sp.x, sp.y, sp.player_id`,
        [matchId],
      );

      return {
        match_id: matchId,
        moments: buildMoments({ homeTeamId: match.home_team_id, events, positions }),
      };
    });
  }
}
