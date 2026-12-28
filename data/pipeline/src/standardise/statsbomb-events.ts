/** A match's events to event rows, with the shots, substitutions and formations read off them. */
import { flag, idOf, int, nameOf, point, point3 } from '../coerce.ts';
import type { CoercionStats } from '../coerce.ts';
import { detailOf, obj } from './statsbomb-json.ts';
import type { Json } from './statsbomb-json.ts';
import { periodOffsetMs } from './statsbomb-minutes.ts';
import type { PeriodTimings } from './statsbomb-minutes.ts';
import { passesById, standardiseShot } from './statsbomb-shots.ts';
import { MAX_PLAYING_PERIOD, parseTimestampMs } from './minutes.ts';
import type {
  StdEvent,
  StdShot,
  StdShotPlayer,
  StdSubstitution,
  StdTeamFormation,
} from './types.ts';

/**
 * Event types that can carry `aerial_won` (the winner's side of an aerial duel). Checked on the full
 * 2015/16 Premier League: 16,845 flags on exactly these types against 16,845 'Aerial Lost' duels.
 */
const AERIAL_WON_TYPES: ReadonlySet<string> = new Set(['Pass', 'Clearance', 'Miscontrol', 'Shot']);

/** The fields an event needs to become a row at all. */
interface EventKey {
  id: string;
  type: string;
  period: number;
  teamId: number;
  idx: number;
}

function eventKeyOf(ev: Json): EventKey | null {
  const id = ev['id'];
  const type = nameOf(ev['type']);
  const period = int(ev['period']);
  const teamId = idOf(ev['team']);
  const idx = int(ev['index']);
  if (typeof id !== 'string' || !type || period === null || teamId === null || idx === null) {
    return null;
  }
  return { id, type, period, teamId, idx };
}

/** The fields that exist only on some event types. */
function subtypeFields(type: string, detail: Json | undefined) {
  // `cross`, `cut_back` and `switch` are present only when true, so on a pass absence is false; on
  // any other event they are not applicable (NULL).
  const isPass = type === 'Pass';
  return {
    recipient_id: isPass ? idOf(detail?.['recipient']) : null,
    pass_type: isPass ? nameOf(detail?.['type']) : null,
    pass_height: isPass ? nameOf(detail?.['height']) : null,
    pass_technique: isPass ? nameOf(detail?.['technique']) : null,
    pass_cross: isPass ? flag(detail?.['cross']) : null,
    pass_cut_back: isPass ? flag(detail?.['cut_back']) : null,
    pass_switch: isPass ? flag(detail?.['switch']) : null,
    gk_type: type === 'Goal Keeper' ? nameOf(detail?.['type']) : null,
    duel_type: type === 'Duel' ? nameOf(detail?.['type']) : null,
    // A foul or bad behaviour carries the booking under its own detail object.
    card: type === 'Foul Committed' || type === 'Bad Behaviour' ? nameOf(detail?.['card']) : null,
    // Present only when true, so absence is false on the types that can carry it.
    aerial_won: AERIAL_WON_TYPES.has(type) ? flag(detail?.['aerial_won']) : null,
  };
}

function eventRow(
  ev: Json,
  key: EventKey,
  detail: Json | undefined,
  matchId: number,
  timings: PeriodTimings,
  stats: CoercionStats,
): StdEvent {
  const { type, period } = key;
  const tsMs = parseTimestampMs(ev['timestamp']) ?? 0;
  const loc = point(ev['location']);
  stats.record('event.location', loc !== null);

  // Pass, carry and shot all keep their end point under `end_location` (a shot's has a z too).
  const endLoc = point3(detail?.['end_location']);

  let outcome = nameOf(detail?.['outcome']);
  let bodyPart: string | null = null;
  if (detail) {
    bodyPart = nameOf(detail['body_part']);
    if (type === 'Pass') stats.record('pass.body_part', bodyPart !== null);
  }
  // Outcome is present only on a FAILED pass; absence means complete, by spec.
  if (type === 'Pass' && outcome === null) outcome = 'Complete';

  return {
    event_id: key.id,
    match_id: matchId,
    idx: key.idx,
    period,
    minute: int(ev['minute']) ?? 0,
    second: int(ev['second']) ?? 0,
    t_ms: periodOffsetMs(period, timings) + tsMs,
    team_id: key.teamId,
    player_id: idOf(ev['player']),
    possession: int(ev['possession']),
    play_pattern: nameOf(ev['play_pattern']),
    type,
    outcome,
    x: loc?.x ?? null,
    y: loc?.y ?? null,
    end_x: endLoc?.x ?? null,
    end_y: endLoc?.y ?? null,
    body_part: bodyPart,
    under_pressure: flag(ev['under_pressure']),
    ...subtypeFields(type, detail),
    // Top-level and present only when true, like under_pressure.
    counterpress: flag(ev['counterpress']),
    // The team in possession; a possession also holds the other team's pressures and duels.
    possession_team_id: idOf(ev['possession_team']),
  };
}

/** StatsBomb stores the formation as a number (4231); it is kept as digits. */
function formationOf(tactics: Json | undefined): string | null {
  const formation = tactics?.['formation'];
  if (typeof formation !== 'number' && typeof formation !== 'string') return null;
  return String(formation).replace(/\D/g, '') || null;
}

/** Adds each named player's position under `${teamId}|${playerId}`. */
function addStartPositions(
  positions: Map<string, string>,
  tactics: Json | undefined,
  teamId: number,
): void {
  const xi = tactics?.['lineup'];
  if (!Array.isArray(xi)) return;
  for (const slot of xi) {
    const o = obj(slot);
    const pid = idOf(o?.['player']);
    const pos = nameOf(o?.['position']);
    if (pid !== null && pos) positions.set(`${teamId}|${pid}`, pos);
  }
}

function substitutionOf(event: StdEvent, detail: Json | undefined): StdSubstitution | null {
  const off = event.player_id;
  const on = idOf(detail?.['replacement']);
  if (off === null || on === null) return null;
  return {
    match_id: event.match_id,
    team_id: event.team_id,
    t_ms: event.t_ms,
    minute: event.minute,
    player_off: off,
    player_on: on,
  };
}

export function standardiseEvents(
  rawEvents: Json[],
  matchId: number,
  timings: PeriodTimings,
  stats: CoercionStats,
) {
  const passes = passesById(rawEvents);
  const events: StdEvent[] = [];
  const shots: StdShot[] = [];
  const shotPlayers: StdShotPlayer[] = [];
  const substitutions: StdSubstitution[] = [];
  const formations: StdTeamFormation[] = [];
  /** `${teamId}|${playerId}` -> position named in that team's Starting XI. */
  const startPositions = new Map<string, string>();

  for (const ev of rawEvents) {
    const key = eventKeyOf(ev);
    if (!key) {
      stats.record('event.well_formed', false);
      continue;
    }
    const { type, teamId } = key;
    const detail = detailOf(ev, type);
    const event = eventRow(ev, key, detail, matchId, timings, stats);
    events.push(event);

    if (type === 'Starting XI') {
      const tactics = obj(ev['tactics']);
      const formation = formationOf(tactics);
      if (formation) formations.push({ match_id: matchId, team_id: teamId, formation });
      addStartPositions(startPositions, tactics, teamId);
    }
    if (type === 'Substitution') {
      const substitution = substitutionOf(event, detail);
      if (substitution) substitutions.push(substitution);
    }
    // Period 5 is the shoot-out: those kicks are not shots in the xG sense.
    if (type === 'Shot' && detail && key.period <= MAX_PLAYING_PERIOD) {
      const read = standardiseShot(event, detail, passes, stats);
      if (read) {
        shots.push(read.shot);
        shotPlayers.push(...read.players);
      }
    }
  }
  return { events, shots, shotPlayers, substitutions, formations, startPositions };
}
