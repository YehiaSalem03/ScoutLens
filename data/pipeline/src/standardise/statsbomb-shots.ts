/** A shot event to its shot row and the players in its freeze frame. */
import { flag, idOf, nameOf, num, point, point3 } from '../coerce.ts';
import type { CoercionStats } from '../coerce.ts';
import { defendersInCone, goalkeeperFeatures, goalkeeperId } from './geometry.ts';
import type { FreezeFrameEntry, Point } from './geometry.ts';
import { detailOf, obj } from './statsbomb-json.ts';
import type { Json } from './statsbomb-json.ts';
import type { StdEvent, StdShot, StdShotPlayer } from './types.ts';

/** A shot's assist type is read off the pass it names as its key pass. */
export function passesById(events: Json[]): Map<string, Json> {
  const passes = new Map<string, Json>();
  for (const ev of events) {
    if (nameOf(ev['type']) === 'Pass' && typeof ev['id'] === 'string') passes.set(ev['id'], ev);
  }
  return passes;
}

function assistTypeOf(pass: Json | undefined): string | null {
  if (!pass) return null;
  const type = nameOf(pass['type']);
  if (type) return type;
  if (nameOf(pass['technique']) === 'Through Ball') return 'Through Ball';
  if (flag(pass['cross'])) return 'Cross';
  if (flag(pass['cut_back'])) return 'Cut-back';
  if (flag(pass['switch'])) return 'Switch';
  return 'Regular Play';
}

function freezeFrameOf(shot: Json): FreezeFrameEntry[] | null {
  const raw = shot['freeze_frame'];
  if (!Array.isArray(raw)) return null;
  const out: FreezeFrameEntry[] = [];
  for (const entry of raw) {
    const o = obj(entry);
    const location = point(o?.['location']);
    if (!o || !location) continue;
    out.push({
      location,
      isTeammate: flag(o['teammate']),
      isGoalkeeper: nameOf(o['position']) === 'Goalkeeper',
      playerId: idOf(o['player']),
    });
  }
  return out;
}

function shotPlayersOf(event: StdEvent, frame: FreezeFrameEntry[]): StdShotPlayer[] {
  return frame.map((p) => ({
    event_id: event.event_id,
    match_id: event.match_id,
    player_id: p.playerId ?? null,
    x: p.location.x,
    y: p.location.y,
    is_teammate: p.isTeammate,
    is_keeper: p.isGoalkeeper,
  }));
}

function shotRow(
  event: StdEvent,
  playerId: number,
  loc: Point,
  detail: Json,
  frame: FreezeFrameEntry[] | null,
  passes: ReadonlyMap<string, Json>,
  stats: CoercionStats,
): StdShot {
  const xgStatsbomb = num(detail['statsbomb_xg']);
  stats.record('shot.statsbomb_xg', xgStatsbomb !== null);
  const keyPassId = typeof detail['key_pass_id'] === 'string' ? detail['key_pass_id'] : null;
  const keyPass = keyPassId ? passes.get(keyPassId) : undefined;
  const shotOutcome = nameOf(detail['outcome']) ?? 'Unknown';
  const gk = frame ? goalkeeperFeatures(loc, frame) : { gk_distance: null, gk_off_line: null };
  const endLoc = point3(detail['end_location']);
  return {
    event_id: event.event_id,
    match_id: event.match_id,
    team_id: event.team_id,
    player_id: playerId,
    x: loc.x,
    y: loc.y,
    minute: event.minute,
    body_part: event.body_part,
    technique: nameOf(detail['technique']),
    shot_type: nameOf(detail['type']),
    assist_type: keyPass ? assistTypeOf(detailOf(keyPass, 'Pass')) : null,
    first_time: flag(detail['first_time']),
    under_pressure: event.under_pressure,
    defenders_in_cone: frame ? defendersInCone(loc, frame) : null,
    gk_distance: gk.gk_distance,
    gk_off_line: gk.gk_off_line,
    is_penalty: nameOf(detail['type']) === 'Penalty',
    outcome: shotOutcome,
    is_goal: shotOutcome === 'Goal',
    xg: null,
    xg_statsbomb: xgStatsbomb,
    key_pass_id: keyPassId,
    end_z: endLoc?.z ?? null,
    end_y: endLoc?.y ?? null,
    one_on_one: flag(detail['one_on_one']),
    follows_dribble: flag(detail['follows_dribble']),
    deflected: flag(detail['deflected']),
    gk_id: frame ? goalkeeperId(frame) : null,
  };
}

/** Null when the event has no shooter or no location, so there is no shot to model. */
export function standardiseShot(
  event: StdEvent,
  detail: Json,
  passes: ReadonlyMap<string, Json>,
  stats: CoercionStats,
): { shot: StdShot; players: StdShotPlayer[] } | null {
  const playerId = event.player_id;
  const { x, y } = event;
  if (playerId === null || x === null || y === null) {
    stats.record('shot.well_formed', false);
    return null;
  }
  const frame = freezeFrameOf(detail);
  stats.record('shot.freeze_frame', frame !== null);
  const players = shotPlayersOf(event, frame ?? []);
  const shot = shotRow(event, playerId, { x, y }, detail, frame, passes, stats);
  return { shot, players };
}
