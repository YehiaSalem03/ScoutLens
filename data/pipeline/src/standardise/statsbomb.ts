/**
 * StatsBomb Open Data (events v4 / lineups / matches) to the standardised shapes.
 *
 * One pure function per match, no I/O, so the whole mapping is
 * testable on the synthetic fixtures. Every field that StatsBomb encodes by
 * absence goes through coerce.ts, where the "unknown vs false" choice is explicit:
 *   - pass outcome absent        -> 'Complete' (outcome is present only on failure, by spec)
 *   - body_part absent           -> NULL (unknown; never a default foot)
 *   - under_pressure absent      -> false (present only when true, by spec)
 * Coordinates are kept in the acting team's frame (trap 1); see geometry.ts.
 */
import { CoercionStats, int, nameOf, opt } from '../coerce.ts';
import { standardiseEvents } from './statsbomb-events.ts';
import { obj } from './statsbomb-json.ts';
import type { Json } from './statsbomb-json.ts';
import { standardiseLineups } from './statsbomb-lineups.ts';
import { periodTimings } from './statsbomb-minutes.ts';
import type { StdMatchData, StdMatchInfo } from './types.ts';

export interface RawStatsBombMatch {
  /** One element of matches/<cid>/<sid>.json. */
  match: Json;
  /** events/<match_id>.json. */
  events: Json[];
  /** lineups/<match_id>.json. */
  lineups: Json[];
}

function standardiseMatchInfo(match: Json, compSeason: string): StdMatchInfo {
  const home = obj(match['home_team']);
  const away = obj(match['away_team']);
  const matchId = int(match['match_id']);
  const homeId = int(home?.['home_team_id']);
  const awayId = int(away?.['away_team_id']);
  if (matchId === null || homeId === null || awayId === null) {
    throw new Error('match record without match_id / home_team_id / away_team_id');
  }
  return {
    matchId,
    compSeason,
    matchDate: String(match['match_date'] ?? ''),
    stage: nameOf(match['competition_stage']),
    homeTeamId: homeId,
    homeTeamName: String(home?.['home_team_name'] ?? ''),
    awayTeamId: awayId,
    awayTeamName: String(away?.['away_team_name'] ?? ''),
    homeScore: int(match['home_score']),
    awayScore: int(match['away_score']),
    lastUpdated: opt(typeof match['last_updated'] === 'string' ? match['last_updated'] : null),
    matchWeek: int(match['match_week']),
  };
}

export function standardiseStatsBomb(
  raw: RawStatsBombMatch,
  compSeason: string,
  stats: CoercionStats = new CoercionStats(),
): StdMatchData {
  const info = standardiseMatchInfo(raw.match, compSeason);
  const matchId = info.matchId;
  const timings = periodTimings(raw.events);
  const { startPositions, ...fromEvents } = standardiseEvents(raw.events, matchId, timings, stats);
  const fromLineups = standardiseLineups(raw.lineups, matchId, startPositions, timings.endClockS);

  return {
    match: info,
    events: fromEvents.events,
    shots: fromEvents.shots,
    shotPlayers: fromEvents.shotPlayers,
    playerMatches: fromLineups.playerMatches,
    spells: fromLineups.spells,
    players: fromLineups.players,
    substitutions: fromEvents.substitutions,
    formations: fromEvents.formations,
  };
}
