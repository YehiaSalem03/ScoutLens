/**
 * Full-time match stats: team and player figures from the whole match, plus the match rating.
 *
 * Design position: three reads (team sums, player sums, lineup) over the match's events, with
 * the counting rules the season metrics use (progressive flag stored on the event, won tackles
 * and interceptions, touches from the same action list). Penalty shoot-out events (period 5)
 * are left out of every figure. Possession is the share of the two sides' passes, because the
 * data holds no ball-in-play clock; the screen labels it that way.
 */
import { NotFoundException } from '@nestjs/common';
import { TUNABLES, type PositionGroupId } from '@scoutlens/shared';
import type { Db } from '../data/duckdb.service';
import type { MatchStats, PlayerMatchStats, TeamMatchStats } from './matches.schemas';
import { matchRating } from './rating';

/** Last period whose play counts (4 = second half of extra time); 5 is the shoot-out. */
const LAST_PLAYED_PERIOD = 4;
const WON = `('Won', 'Success In Play', 'Success Out')`;
/** Same action list as the season "touches" metric (transforms/player/sql.ts TOUCH_TYPES). */
const TOUCH_TYPES = `('Pass', 'Shot', 'Dribble', 'Miscontrol', 'Dispossessed', 'Clearance', 'Interception', 'Ball Recovery', 'Block', 'Goal Keeper')`;
const ON_TARGET = `('Goal', 'Saved', 'Saved to Post', 'Saved Off Target')`;
const BIG = TUNABLES.match.bigChanceXg.value;
const FINAL_THIRD_X = TUNABLES.team.finalThirdMinX.value;

/** Counting columns shared by the team read and the player read, so the two can never disagree. */
const EVENT_COUNTS = `
  count(*) FILTER (WHERE type = 'Pass' AND coalesce(outcome, '') <> 'Injury Clearance')::INTEGER AS passes,
  count(*) FILTER (WHERE type = 'Pass' AND outcome = 'Complete')::INTEGER AS passes_completed,
  count(*) FILTER (WHERE type = 'Pass' AND coalesce(outcome, '') <> 'Injury Clearance' AND x >= ${FINAL_THIRD_X})::INTEGER AS final_third_passes,
  count(*) FILTER (WHERE type = 'Pass' AND coalesce(is_progressive, FALSE))::INTEGER AS progressive_passes,
  count(*) FILTER (WHERE type IN ${TOUCH_TYPES} AND x IS NOT NULL)::INTEGER AS touches,
  count(*) FILTER (WHERE type = 'Dribble' AND outcome = 'Complete')::INTEGER AS dribbles,
  count(*) FILTER (WHERE aerial_won)::INTEGER AS aerials_won,
  count(*) FILTER (WHERE type = 'Duel' AND duel_type = 'Aerial Lost')::INTEGER AS aerials_lost,
  count(*) FILTER (WHERE type = 'Pressure' AND counterpress)::INTEGER AS counterpressures,
  count(*) FILTER (WHERE (type = 'Duel' AND outcome IN ${WON}) OR (type = 'Interception' AND outcome IN ${WON}))::INTEGER AS tackles_interceptions,
  count(*) FILTER (WHERE type = 'Dispossessed' OR type = 'Miscontrol')::INTEGER AS turnovers,
  sum(xt_added) FILTER (WHERE type IN ('Pass', 'Carry')) AS xt,
  count(*) FILTER (WHERE card IN ('Yellow Card', 'Second Yellow'))::INTEGER AS yellow_cards,
  count(*) FILTER (WHERE card IN ('Red Card', 'Second Yellow'))::INTEGER AS red_cards`;

interface CountRow {
  passes: number;
  passes_completed: number;
  final_third_passes: number;
  progressive_passes: number;
  touches: number;
  dribbles: number;
  aerials_won: number;
  aerials_lost: number;
  counterpressures: number;
  tackles_interceptions: number;
  turnovers: number;
  xt: number | null;
  yellow_cards: number;
  red_cards: number;
}

interface TeamEventRow extends CountRow {
  team_id: number;
  corners: number;
  fouls: number;
  offsides: number;
  saves: number;
  own_goals_for: number;
}

interface TeamShotRow {
  team_id: number;
  goals: number;
  shots: number;
  shots_on_target: number;
  big_chances: number;
  xg: number | null;
  npxg: number | null;
}

interface PlayerEventRow extends CountRow {
  player_id: number;
}

interface PlayerShotRow {
  player_id: number;
  goals: number;
  shots: number;
  xg: number | null;
}

interface PlayerCreationRow {
  player_id: number;
  key_passes: number;
  assists: number;
  xa: number | null;
}

const round = (v: number | null, dp: number): number | null => {
  if (v === null) return null;
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};

const pct = (num: number, den: number): number | null =>
  den > 0 ? round((num / den) * 100, 1) : null;

export async function buildMatchStats(db: Db, matchId: number): Promise<MatchStats> {
  const [match] = await db.all<{
    home_team_id: number;
    away_team_id: number;
    home_score: number | null;
    away_score: number | null;
  }>('SELECT home_team_id, away_team_id, home_score, away_score FROM matches WHERE match_id = ?', [
    matchId,
  ]);
  if (!match) throw new NotFoundException(`No match with id ${matchId}.`);

  const played = `match_id = ? AND period <= ${LAST_PLAYED_PERIOD}`;
  const teamEvents = await db.all<TeamEventRow>(
    `SELECT team_id, ${EVENT_COUNTS},
       count(*) FILTER (WHERE type = 'Pass' AND pass_type = 'Corner')::INTEGER AS corners,
       count(*) FILTER (WHERE type = 'Foul Committed')::INTEGER AS fouls,
       count(*) FILTER (WHERE type = 'Pass' AND outcome = 'Pass Offside')::INTEGER AS offsides,
       count(*) FILTER (WHERE type = 'Goal Keeper' AND (gk_type LIKE '%Saved%' OR gk_type = 'Save'))::INTEGER AS saves,
       count(*) FILTER (WHERE type = 'Own Goal For')::INTEGER AS own_goals_for
     FROM events WHERE ${played} GROUP BY team_id`,
    [matchId],
  );
  const teamShots = await db.all<TeamShotRow>(
    `SELECT s.team_id,
       count(*) FILTER (WHERE s.is_goal)::INTEGER AS goals,
       count(*)::INTEGER AS shots,
       count(*) FILTER (WHERE s.outcome IN ${ON_TARGET})::INTEGER AS shots_on_target,
       count(*) FILTER (WHERE s.xg >= ${BIG})::INTEGER AS big_chances,
       sum(s.xg) AS xg,
       sum(s.xg) FILTER (WHERE NOT s.is_penalty) AS npxg
     FROM shots s JOIN events e ON e.event_id = s.event_id
     WHERE e.match_id = ? AND e.period <= ${LAST_PLAYED_PERIOD} GROUP BY s.team_id`,
    [matchId],
  );
  const xgApplied =
    (
      await db.all<{ n: number }>(
        `SELECT count(*)::INTEGER AS n FROM shots s JOIN events e ON e.event_id = s.event_id
         WHERE e.match_id = ? AND e.period <= ${LAST_PLAYED_PERIOD} AND s.xg IS NULL`,
        [matchId],
      )
    )[0]?.n === 0;
  const hasXt = teamEvents.some((t) => t.xt !== null);

  const sideOf = (teamId: number): TeamMatchStats => {
    const ev = teamEvents.find((t) => t.team_id === teamId);
    const sh = teamShots.find((t) => t.team_id === teamId);
    const other = teamEvents.find((t) => t.team_id !== teamId);
    const passes = ev?.passes ?? 0;
    const totalPasses = passes + (other?.passes ?? 0);
    const score = teamId === match.home_team_id ? match.home_score : match.away_score;
    return {
      goals: score ?? (sh?.goals ?? 0) + (ev?.own_goals_for ?? 0),
      xg: xgApplied ? round(sh?.xg ?? 0, 2) : null,
      npxg: xgApplied ? round(sh?.npxg ?? 0, 2) : null,
      shots: sh?.shots ?? 0,
      shots_on_target: sh?.shots_on_target ?? 0,
      big_chances: sh?.big_chances ?? 0,
      possession_pct: pct(passes, totalPasses),
      passes,
      pass_pct: pct(ev?.passes_completed ?? 0, passes),
      final_third_passes: ev?.final_third_passes ?? 0,
      corners: ev?.corners ?? 0,
      fouls: ev?.fouls ?? 0,
      yellow_cards: ev?.yellow_cards ?? 0,
      red_cards: ev?.red_cards ?? 0,
      offsides: ev?.offsides ?? 0,
      saves: ev?.saves ?? 0,
      tackles_interceptions: ev?.tackles_interceptions ?? 0,
      xt: hasXt ? round(ev?.xt ?? 0, 3) : null,
    };
  };

  const playerEvents = await db.all<PlayerEventRow>(
    `SELECT player_id, ${EVENT_COUNTS} FROM events WHERE ${played} AND player_id IS NOT NULL GROUP BY player_id`,
    [matchId],
  );
  const playerShots = await db.all<PlayerShotRow>(
    `SELECT s.player_id, count(*) FILTER (WHERE s.is_goal)::INTEGER AS goals, count(*)::INTEGER AS shots, sum(s.xg) AS xg
     FROM shots s JOIN events e ON e.event_id = s.event_id
     WHERE e.match_id = ? AND e.period <= ${LAST_PLAYED_PERIOD} GROUP BY s.player_id`,
    [matchId],
  );
  const creation = await db.all<PlayerCreationRow>(
    `SELECT p.player_id, count(*)::INTEGER AS key_passes, count(*) FILTER (WHERE s.is_goal)::INTEGER AS assists, sum(s.xg) AS xa
     FROM shots s JOIN events p ON p.event_id = s.key_pass_id
     WHERE s.match_id = ? AND p.period <= ${LAST_PLAYED_PERIOD} GROUP BY p.player_id`,
    [matchId],
  );
  const lineup = await db.all<{
    player_id: number;
    team_id: number;
    name: string | null;
    nickname: string | null;
    started: boolean;
    minutes: number | null;
    position_group: PositionGroupId | null;
  }>(
    `SELECT pm.player_id, pm.team_id, p.name, p.nickname, pm.started, pm.minutes, pm.position_group
     FROM player_match pm LEFT JOIN players p ON p.player_id = pm.player_id
     WHERE pm.match_id = ?
     ORDER BY pm.started DESC, pm.minutes DESC NULLS LAST, p.name`,
    [matchId],
  );

  const events = new Map(playerEvents.map((r) => [r.player_id, r]));
  const shots = new Map(playerShots.map((r) => [r.player_id, r]));
  const made = new Map(creation.map((r) => [r.player_id, r]));

  const players: PlayerMatchStats[] = lineup.map((l) => {
    const ev = events.get(l.player_id);
    const sh = shots.get(l.player_id);
    const cr = made.get(l.player_id);
    const minutes = l.minutes ?? 0;
    const goals = sh?.goals ?? 0;
    const xg = xgApplied ? (sh?.xg ?? 0) : null;
    const xa = xgApplied ? (cr?.xa ?? 0) : null;
    const xt = hasXt ? (ev?.xt ?? 0) : null;
    const { rating, rating_parts } = matchRating({
      position_group: l.position_group,
      minutes,
      goals,
      xg: xg ?? 0,
      assists: cr?.assists ?? 0,
      xa: xa ?? 0,
      xt: xt ?? 0,
      tackles_interceptions: ev?.tackles_interceptions ?? 0,
      turnovers: ev?.turnovers ?? 0,
      yellow_cards: ev?.yellow_cards ?? 0,
      red_cards: ev?.red_cards ?? 0,
    });
    return {
      player_id: l.player_id,
      name: l.name ?? `Player ${l.player_id}`,
      nickname: l.nickname,
      team_id: l.team_id,
      position_group: l.position_group,
      minutes,
      started: l.started,
      goals,
      assists: cr?.assists ?? 0,
      shots: sh?.shots ?? 0,
      xg: round(xg, 2),
      xa: round(xa, 2),
      key_passes: cr?.key_passes ?? 0,
      passes: ev?.passes ?? 0,
      pass_pct: pct(ev?.passes_completed ?? 0, ev?.passes ?? 0),
      progressive_passes: ev?.progressive_passes ?? 0,
      touches: ev?.touches ?? 0,
      dribbles: ev?.dribbles ?? 0,
      tackles_interceptions: ev?.tackles_interceptions ?? 0,
      aerials_won: ev?.aerials_won ?? 0,
      aerials_lost: ev?.aerials_lost ?? 0,
      counterpressures: ev?.counterpressures ?? 0,
      xt: round(xt, 3),
      yellow_cards: ev?.yellow_cards ?? 0,
      red_cards: ev?.red_cards ?? 0,
      rating,
      rating_parts,
    };
  });

  return { teams: { home: sideOf(match.home_team_id), away: sideOf(match.away_team_id) }, players };
}
