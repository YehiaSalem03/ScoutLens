import type { MatchDetail } from '@/lib/api';

export type LineupPlayer = MatchDetail['lineups']['home'][number];

export interface PlacedPlayer {
  player: LineupPlayer;
  /** 0 to 100 across the pitch, left to right. */
  x: number;
  /** 0 to 100 down the pitch; the attacking end is at the top. */
  y: number;
}

/** Where each line of the team stands: forwards high on the board, keeper at the bottom. */
const ROW_Y = { ST: 15, AM_W: 33, DM_CM: 53, DEF: 72, GK: 90 } as const;

const STARTERS = 11;

/** The eleven who started; if the data does not say who started, the first eleven listed. */
export function startingXi(players: readonly LineupPlayer[]): LineupPlayer[] {
  const started = players.filter((p) => p.started);
  return (started.length > 0 ? started : players).slice(0, STARTERS);
}

/** Full-backs on the outside of the centre-backs, so a back four reads as one. */
function defenceOrder(cb: LineupPlayer[], fb: LineupPlayer[]): LineupPlayer[] {
  const [left, right, ...extra] = fb;
  return [...(left ? [left] : []), ...cb, ...(right ? [right] : []), ...extra];
}

function spread(players: readonly LineupPlayer[], y: number): PlacedPlayer[] {
  return players.map((player, i) => ({ player, x: ((i + 1) / (players.length + 1)) * 100, y }));
}

/**
 * Puts a starting eleven on a portrait pitch by position group. The match data has no formation,
 * so this is a convention (lines by role, evenly spread), not a claim about the shape the team
 * played; a player with no recorded position stands with the midfielders.
 */
export function layoutXi(players: readonly LineupPlayer[]): PlacedPlayer[] {
  const xi = startingXi(players);
  const of = (...groups: (string | null)[]) => xi.filter((p) => groups.includes(p.position_group));
  return [
    ...spread(of('ST'), ROW_Y.ST),
    ...spread(of('AM_W'), ROW_Y.AM_W),
    ...spread(of('DM_CM', null), ROW_Y.DM_CM),
    ...spread(defenceOrder(of('CB'), of('FB')), ROW_Y.DEF),
    ...spread(of('GK'), ROW_Y.GK),
  ];
}
