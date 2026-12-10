/**
 * Replay data access: loads one match's events and builds its frames.
 *
 * Design position: the database is read once per connection and the frames are built in memory,
 * so a replay holds no database connection while it plays (a 90-minute stream at 1x would
 * otherwise pin one for 90 minutes). The clock timers it creates are counted so a leaked timer
 * is observable, which is what the abort test asserts on.
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DuckDbService } from '../data/duckdb.service';
import { CountingScheduler } from './clock';
import type { ReplayFrame } from './replay.schemas';
import { buildFrames, type TimelineEvent, type TimelineSub } from './timeline';

export interface ReplayRequest {
  matchId: number;
  from: number;
  focusPlayer?: number | undefined;
}

@Injectable()
export class ReplayService {
  /** Every clock timer goes through this, so `activeTimers` is the number armed right now. */
  readonly scheduler = new CountingScheduler();

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get activeTimers(): number {
    return this.scheduler.active;
  }

  frames(req: ReplayRequest): Promise<ReplayFrame[]> {
    return this.duck.withConnection(async (db) => {
      const [match] = await db.all<{ home_team_id: number; away_team_id: number }>(
        'SELECT home_team_id, away_team_id FROM matches WHERE match_id = ?',
        [req.matchId],
      );
      if (!match) throw new NotFoundException(`No match with id ${req.matchId}.`);

      if (req.focusPlayer !== undefined) {
        const found = await db.all(
          'SELECT 1 FROM player_match WHERE match_id = ? AND player_id = ?',
          [req.matchId, req.focusPlayer],
        );
        if (found.length === 0) {
          throw new NotFoundException(
            `Player ${req.focusPlayer} did not play in match ${req.matchId}.`,
          );
        }
      }

      const events = await db.all<TimelineEvent>(
        `SELECT e.idx::INTEGER AS idx, e.period::INTEGER AS period, e.minute::INTEGER AS minute,
           e.second::INTEGER AS second, e.t_ms::DOUBLE AS t_ms, e.team_id, e.player_id, e.recipient_id,
           p.name AS player_name, e.type, e.outcome,
           e.x_home AS x, e.y_home AS y, e.end_x_home AS end_x, e.end_y_home AS end_y,
           e.xt_added, s.xg
         FROM events_home_frame e
         LEFT JOIN players p ON p.player_id = e.player_id
         LEFT JOIN shots s ON s.event_id = e.event_id
         WHERE e.match_id = ?
         ORDER BY e.idx`,
        [req.matchId],
      );
      if (events.length === 0)
        throw new NotFoundException(`Match ${req.matchId} has no events to replay.`);

      const subs = await db.all<TimelineSub>(
        'SELECT team_id, t_ms::DOUBLE AS t_ms, minute::INTEGER AS minute, player_off, player_on FROM substitutions WHERE match_id = ?',
        [req.matchId],
      );

      return buildFrames({
        homeTeamId: match.home_team_id,
        awayTeamId: match.away_team_id,
        events,
        subs,
        focusPlayerId: req.focusPlayer ?? null,
        from: req.from,
      });
    });
  }
}
