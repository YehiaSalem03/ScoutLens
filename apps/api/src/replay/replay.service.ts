/**
 * Replay data access: loads one match, then builds its frames.
 *
 * Design position: the database is read once per connection and the frames are built in memory,
 * so a replay holds no database connection while it plays (a 90-minute stream at 1x would
 * otherwise pin one for 90 minutes). The clock timers it creates are counted so a leaked timer
 * is observable, which is what the abort test asserts on. Loading is apart from building because
 * the load can refuse a match, and a refusal has to happen before the stream opens (ReplayGuard).
 */
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DuckDbService } from '../data/duckdb.service';
import { CountingScheduler } from './clock';
import type { ReplayFrame } from './replay.schemas';
import { buildFrames, type TimelineEvent, type TimelineSub } from './timeline';

/** Everything the frames are built from: the database is not read again after this. */
export interface ReplayMatch {
  homeTeamId: number;
  awayTeamId: number;
  events: TimelineEvent[];
  subs: TimelineSub[];
}

@Injectable()
export class ReplayService {
  /** Every clock timer goes through this, so `activeTimers` is the number armed right now. */
  readonly scheduler = new CountingScheduler();

  constructor(@Inject(DuckDbService) private readonly duck: DuckDbService) {}

  get activeTimers(): number {
    return this.scheduler.active;
  }

  load(matchId: number): Promise<ReplayMatch> {
    return this.duck.withConnection(async (db) => {
      const [match] = await db.all<{ home_team_id: number; away_team_id: number }>(
        'SELECT home_team_id, away_team_id FROM matches WHERE match_id = ?',
        [matchId],
      );
      if (!match) throw new NotFoundException(`No match with id ${matchId}.`);

      const events = await db.all<TimelineEvent>(
        `SELECT e.idx::INTEGER AS idx, e.period::INTEGER AS period, e.minute::INTEGER AS minute,
           e.second::INTEGER AS second, e.t_ms::DOUBLE AS t_ms, e.team_id, e.player_id, e.recipient_id,
           COALESCE(NULLIF(trim(p.nickname), ''), p.name) AS player_name, e.type, e.outcome,
           e.x_home AS x, e.y_home AS y, e.end_x_home AS end_x, e.end_y_home AS end_y,
           e.xt_added, s.xg, kp.player_id AS key_pass_player_id,
           COALESCE(e.aerial_won, FALSE) AS aerial_won,
           COALESCE(e.type = 'Duel' AND e.duel_type = 'Aerial Lost', FALSE) AS aerial_lost,
           COALESCE(e.counterpress, FALSE) AS counterpress
         FROM events_home_frame e
         LEFT JOIN players p ON p.player_id = e.player_id
         LEFT JOIN shots s ON s.event_id = e.event_id
         LEFT JOIN events kp ON kp.event_id = s.key_pass_id
         WHERE e.match_id = ?
         ORDER BY e.idx`,
        [matchId],
      );
      if (events.length === 0)
        throw new NotFoundException(`Match ${matchId} has no events to replay.`);

      const subs = await db.all<TimelineSub>(
        'SELECT team_id, t_ms::DOUBLE AS t_ms, minute::INTEGER AS minute, player_off, player_on FROM substitutions WHERE match_id = ?',
        [matchId],
      );

      return { homeTeamId: match.home_team_id, awayTeamId: match.away_team_id, events, subs };
    });
  }

  frames(match: ReplayMatch, from: number): ReplayFrame[] {
    return buildFrames({ ...match, from });
  }
}
