/**
 * StatsBomb Open Data (events v4 / lineups / matches) to the standardised shapes.
 *
 * Design position: one pure function per match, no I/O, so the whole mapping is
 * testable on the synthetic fixtures. Every field that StatsBomb encodes by
 * absence goes through coerce.ts, where the "unknown vs false" choice is explicit:
 *   - pass outcome absent        -> 'Complete' (outcome is present only on failure, by spec)
 *   - body_part absent           -> NULL (unknown; never a default foot)
 *   - under_pressure absent      -> false (present only when true, by spec)
 * Coordinates are kept in the acting team's frame (trap 1); see geometry.ts.
 */
import { CoercionStats, flag, idOf, int, nameOf, num, opt, point, point3 } from '../coerce.ts';
import { defendersInCone, goalkeeperFeatures, goalkeeperId } from './geometry.ts';
import type { FreezeFrameEntry } from './geometry.ts';
import { MAX_PLAYING_PERIOD, minutesPlayed, parseTimestampMs, spellSeconds } from './minutes.ts';
import type { PeriodEndsClockS, PositionSpell } from './minutes.ts';
import { modePositionGroup, positionGroupOf } from './positions.ts';
import type {
  StdEvent,
  StdMatchData,
  StdShotPlayer,
  StdMatchInfo,
  StdPlayer,
  StdPlayerMatch,
  StdPositionSpell,
  StdShot,
  StdSubstitution,
  StdTeamFormation,
} from './types.ts';

type Json = Record<string, unknown>;

export interface RawStatsBombMatch {
  /** One element of matches/<cid>/<sid>.json. */
  match: Json;
  /** events/<match_id>.json. */
  events: Json[];
  /** lineups/<match_id>.json. */
  lineups: Json[];
}

/** Nominal real length of a period when its Half End event is missing (ms). */
const NOMINAL_PERIOD_MS: Record<number, number> = {
  1: 45 * 60_000,
  2: 45 * 60_000,
  3: 15 * 60_000,
  4: 15 * 60_000,
};

/**
 * Event types that can carry `aerial_won` (the winner's side of an aerial duel). Checked on the full
 * 2015/16 Premier League: 16,845 flags on exactly these types against 16,845 'Aerial Lost' duels.
 */
const AERIAL_WON_TYPES: ReadonlySet<string> = new Set(['Pass', 'Clearance', 'Miscontrol', 'Shot']);

/** Type names whose detail object is keyed differently from the lowercased snake-case name. */
const DETAIL_KEY_ALIASES: Record<string, string> = { goal_keeper: 'goalkeeper' };

function obj(value: unknown): Json | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : undefined;
}

/** The type-specific detail object of an event ("Pass" -> ev.pass, "Goal Keeper" -> ev.goalkeeper). */
function detailOf(ev: Json, typeName: string): Json | undefined {
  const key = typeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return obj(ev[DETAIL_KEY_ALIASES[key] ?? key]);
}

interface PeriodTimings {
  /** Real length of each period in ms. */
  durationMs: Record<number, number>;
  /** Clock second at which each period ended. */
  endClockS: PeriodEndsClockS;
}

/**
 * Real period lengths and end clocks, from Half End events (fallback: the last event
 * of the period). Lineup spells and the elapsed-time axis both depend on these.
 */
export function periodTimings(events: Json[]): PeriodTimings {
  const durationMs: Record<number, number> = {};
  const endClockS: PeriodEndsClockS = {};
  const latest = new Map<number, { ms: number; clock: number }>();
  for (const ev of events) {
    const period = int(ev['period']);
    if (period === null || period > MAX_PLAYING_PERIOD) continue;
    const ms = parseTimestampMs(ev['timestamp']);
    const minute = int(ev['minute']);
    const second = int(ev['second']);
    if (ms === null || minute === null || second === null) continue;
    const clock = minute * 60 + second;
    if (nameOf(ev['type']) === 'Half End') {
      durationMs[period] = ms;
      endClockS[period] = clock;
    }
    const seen = latest.get(period);
    if (!seen || ms > seen.ms) latest.set(period, { ms, clock });
  }
  for (const [period, seen] of latest) {
    if (durationMs[period] === undefined) {
      durationMs[period] = seen.ms;
      endClockS[period] = seen.clock;
    }
  }
  return { durationMs, endClockS };
}

function periodOffsetMs(period: number, timings: PeriodTimings): number {
  let offset = 0;
  for (let p = 1; p < period; p++) offset += timings.durationMs[p] ?? NOMINAL_PERIOD_MS[p] ?? 0;
  return offset;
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

  const passesById = new Map<string, Json>();
  for (const ev of raw.events) {
    if (nameOf(ev['type']) === 'Pass' && typeof ev['id'] === 'string') passesById.set(ev['id'], ev);
  }

  const events: StdEvent[] = [];
  const shots: StdShot[] = [];
  const shotPlayers: StdShotPlayer[] = [];
  const substitutions: StdSubstitution[] = [];
  const formations: StdTeamFormation[] = [];
  /** `${teamId}|${playerId}` -> position named in that team's Starting XI. */
  const startPositions = new Map<string, string>();

  for (const ev of raw.events) {
    const id = ev['id'];
    const type = nameOf(ev['type']);
    const period = int(ev['period']);
    const teamId = idOf(ev['team']);
    const idx = int(ev['index']);
    if (typeof id !== 'string' || !type || period === null || teamId === null || idx === null) {
      stats.record('event.well_formed', false);
      continue;
    }
    const minute = int(ev['minute']) ?? 0;
    const second = int(ev['second']) ?? 0;
    const tsMs = parseTimestampMs(ev['timestamp']) ?? 0;
    const tMs = periodOffsetMs(period, timings) + tsMs;
    const detail = detailOf(ev, type);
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

    // Subtype fields. `cross`, `cut_back` and `switch` are present only when true, so on a
    // pass absence is false; on any other event they are not applicable (NULL).
    const isPass = type === 'Pass';
    const underPressure = flag(ev['under_pressure']);
    events.push({
      event_id: id,
      match_id: matchId,
      idx,
      period,
      minute,
      second,
      t_ms: tMs,
      team_id: teamId,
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
      under_pressure: underPressure,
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
      // Top-level and present only when true, like under_pressure.
      counterpress: flag(ev['counterpress']),
      // The team in possession; a possession also holds the other team's pressures and duels.
      possession_team_id: idOf(ev['possession_team']),
    });

    if (type === 'Starting XI') {
      const tactics = obj(ev['tactics']);
      // StatsBomb stores the formation as a number (4231); keep it as digits.
      const formation = tactics?.['formation'];
      if (typeof formation === 'number' || typeof formation === 'string') {
        const digits = String(formation).replace(/\D/g, '');
        if (digits) formations.push({ match_id: matchId, team_id: teamId, formation: digits });
      }
      const xi = tactics?.['lineup'];
      if (Array.isArray(xi)) {
        for (const slot of xi) {
          const o = obj(slot);
          const pid = idOf(o?.['player']);
          const pos = nameOf(o?.['position']);
          if (pid !== null && pos) startPositions.set(`${teamId}|${pid}`, pos);
        }
      }
    }

    if (type === 'Substitution') {
      const off = idOf(ev['player']);
      const on = idOf(detail?.['replacement']);
      if (off !== null && on !== null) {
        substitutions.push({
          match_id: matchId,
          team_id: teamId,
          t_ms: tMs,
          minute,
          player_off: off,
          player_on: on,
        });
      }
    }

    // Period 5 is the shoot-out: those kicks are not shots in the xG sense.
    if (type === 'Shot' && detail && period <= MAX_PLAYING_PERIOD) {
      const playerId = idOf(ev['player']);
      if (playerId === null || loc === null) {
        stats.record('shot.well_formed', false);
        continue;
      }
      const frame = freezeFrameOf(detail);
      stats.record('shot.freeze_frame', frame !== null);
      for (const p of frame ?? []) {
        shotPlayers.push({
          event_id: id,
          match_id: matchId,
          player_id: p.playerId ?? null,
          x: p.location.x,
          y: p.location.y,
          is_teammate: p.isTeammate,
          is_keeper: p.isGoalkeeper,
        });
      }
      const xgStatsbomb = num(detail['statsbomb_xg']);
      stats.record('shot.statsbomb_xg', xgStatsbomb !== null);
      const keyPassId = typeof detail['key_pass_id'] === 'string' ? detail['key_pass_id'] : null;
      const keyPass = keyPassId ? passesById.get(keyPassId) : undefined;
      const shotOutcome = nameOf(detail['outcome']) ?? 'Unknown';
      const gk = frame ? goalkeeperFeatures(loc, frame) : { gk_distance: null, gk_off_line: null };
      shots.push({
        event_id: id,
        match_id: matchId,
        team_id: teamId,
        player_id: playerId,
        x: loc.x,
        y: loc.y,
        minute,
        body_part: bodyPart,
        technique: nameOf(detail['technique']),
        shot_type: nameOf(detail['type']),
        assist_type: keyPass ? assistTypeOf(detailOf(keyPass, 'Pass')) : null,
        first_time: flag(detail['first_time']),
        under_pressure: underPressure,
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
      });
    }
  }

  const playerMatches: StdPlayerMatch[] = [];
  const spells: StdPositionSpell[] = [];
  const players: StdPlayer[] = [];
  for (const team of raw.lineups) {
    const teamId = int(team['team_id']);
    const lineup = team['lineup'];
    if (teamId === null || !Array.isArray(lineup)) continue;
    for (const entry of lineup) {
      const p = obj(entry);
      const playerId = int(p?.['player_id']);
      if (!p || playerId === null) continue;
      players.push({
        player_id: playerId,
        name: String(p['player_name'] ?? ''),
        nickname: opt(typeof p['player_nickname'] === 'string' ? p['player_nickname'] : null),
        country: nameOf(p['country']),
      });
      const rawSpells = Array.isArray(p['positions']) ? p['positions'] : [];
      const typed: { spell: PositionSpell; position: string; startReason: string | null }[] = [];
      for (const s of rawSpells) {
        const o = obj(s);
        if (!o) continue;
        typed.push({
          spell: {
            from: String(o['from'] ?? ''),
            to: typeof o['to'] === 'string' ? o['to'] : null,
            from_period: int(o['from_period']) ?? 1,
            to_period: int(o['to_period']),
          },
          position: String(o['position'] ?? ''),
          startReason: typeof o['start_reason'] === 'string' ? o['start_reason'] : null,
        });
      }
      // No positions means an unused substitute: he did not play, so no player_match row.
      if (typed.length === 0) continue;
      const matchSpells: StdPositionSpell[] = typed.map((t) => ({
        match_id: matchId,
        player_id: playerId,
        team_id: teamId,
        position: t.position,
        position_group: positionGroupOf(t.position),
        minutes: (spellSeconds(t.spell, timings.endClockS) ?? 0) / 60,
      }));
      spells.push(...matchSpells);
      const started = typed.some((t) => t.startReason === 'Starting XI');
      playerMatches.push({
        match_id: matchId,
        player_id: playerId,
        team_id: teamId,
        minutes: minutesPlayed(
          typed.map((t) => t.spell),
          timings.endClockS,
        ),
        started,
        position_group: modePositionGroup(
          matchSpells.map((s) => ({ positionGroup: s.position_group, minutes: s.minutes })),
        ),
        // The announced Starting XI position; a starter missing from the tactics keeps his first spell.
        start_position: started
          ? (startPositions.get(`${teamId}|${playerId}`) ?? typed[0]?.position ?? null)
          : null,
      });
    }
  }

  return {
    match: info,
    events,
    shots,
    shotPlayers,
    playerMatches,
    spells,
    players,
    substitutions,
    formations,
  };
}
