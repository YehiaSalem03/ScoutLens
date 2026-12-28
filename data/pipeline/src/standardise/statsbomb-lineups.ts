/** A match's lineups to players, their appearances and their position spells. */
import { int, nameOf, opt } from '../coerce.ts';
import { obj } from './statsbomb-json.ts';
import type { Json } from './statsbomb-json.ts';
import { playingTime, readSpells } from './statsbomb-minutes.ts';
import type { LineupSpell } from './statsbomb-minutes.ts';
import type { PeriodEndsClockS } from './minutes.ts';
import { modePositionGroup } from './positions.ts';
import type { StdPlayer, StdPlayerMatch, StdPositionSpell } from './types.ts';

interface Appearance {
  match_id: number;
  player_id: number;
  team_id: number;
}

function playerOf(p: Json, playerId: number): StdPlayer {
  return {
    player_id: playerId,
    name: String(p['player_name'] ?? ''),
    nickname: opt(typeof p['player_nickname'] === 'string' ? p['player_nickname'] : null),
    country: nameOf(p['country']),
  };
}

function playerMatchOf(
  ids: Appearance,
  typed: LineupSpell[],
  time: { spells: StdPositionSpell[]; minutes: number | null },
  startPosition: string | undefined,
): StdPlayerMatch {
  const started = typed.some((t) => t.startReason === 'Starting XI');
  return {
    ...ids,
    minutes: time.minutes,
    started,
    position_group: modePositionGroup(
      time.spells.map((s) => ({ positionGroup: s.position_group, minutes: s.minutes })),
    ),
    // The announced Starting XI position; a starter missing from the tactics keeps his first spell.
    start_position: started ? (startPosition ?? typed[0]?.position ?? null) : null,
  };
}

/** `startPositions` maps `${teamId}|${playerId}` to the position named in the Starting XI. */
export function standardiseLineups(
  lineups: Json[],
  matchId: number,
  startPositions: ReadonlyMap<string, string>,
  endClockS: PeriodEndsClockS,
): { players: StdPlayer[]; playerMatches: StdPlayerMatch[]; spells: StdPositionSpell[] } {
  const playerMatches: StdPlayerMatch[] = [];
  const spells: StdPositionSpell[] = [];
  const players: StdPlayer[] = [];
  for (const team of lineups) {
    const teamId = int(team['team_id']);
    const lineup = team['lineup'];
    if (teamId === null || !Array.isArray(lineup)) continue;
    for (const entry of lineup) {
      const p = obj(entry);
      const playerId = int(p?.['player_id']);
      if (!p || playerId === null) continue;
      players.push(playerOf(p, playerId));
      const typed = readSpells(p['positions']);
      // No positions means an unused substitute: he did not play, so no player_match row.
      if (typed.length === 0) continue;
      const ids = { match_id: matchId, player_id: playerId, team_id: teamId };
      const time = playingTime(typed, endClockS, ids);
      spells.push(...time.spells);
      const announced = startPositions.get(`${teamId}|${playerId}`);
      playerMatches.push(playerMatchOf(ids, typed, time, announced));
    }
  }
  return { players, playerMatches, spells };
}
