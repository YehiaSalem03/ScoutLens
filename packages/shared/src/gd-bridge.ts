/**
 * Goal-difference bridge: how a team's expected goal difference becomes its actual one.
 *
 *   xGD  +  finishing  +  goalkeeping/opposition finishing  +  own goals  =  GD
 *
 * Every bar is a difference of the SAME four sums the team_season row
 * stores, so the bars add back to GD identically (the xG terms cancel in pairs). A bridge
 * that is built from separately computed quantities can be off by a rounding or an
 * own-goal double count, and a waterfall that does not close is the first thing a reader
 * checks. Own goals are split out because they are neither chance quality nor finishing:
 * folding them into finishing would credit a striker for an opponent's mistake.
 *
 * The pipeline runs this file through Node type stripping, so it imports nothing.
 */

export interface BridgeInput {
  gf: number;
  ga: number;
  /** Goals credited to the team from opponents' own goals (part of gf). */
  ownGoalsFor: number;
  /** Own goals the team scored against itself (part of ga). */
  ownGoalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
}

export interface Bridge {
  xgDifference: number;
  /** Goals from shots minus the xG of those shots: positive = finished above expectation. */
  finishing: number;
  /** xG conceded minus shot goals conceded: positive = the keeper/opposition under-delivered. */
  goalkeepingAndOppositionFinishing: number;
  ownGoals: number;
  goalDifference: number;
}

export function gdBridge(r: BridgeInput): Bridge {
  return {
    xgDifference: r.xgFor - r.xgAgainst,
    finishing: r.gf - r.ownGoalsFor - r.xgFor,
    goalkeepingAndOppositionFinishing: r.xgAgainst - (r.ga - r.ownGoalsAgainst),
    ownGoals: r.ownGoalsFor - r.ownGoalsAgainst,
    goalDifference: r.gf - r.ga,
  };
}

/** Sum of the four bars; equals `goalDifference` up to float rounding of the xG sums. */
export function bridgeTotal(b: Bridge): number {
  return b.xgDifference + b.finishing + b.goalkeepingAndOppositionFinishing + b.ownGoals;
}

/** Float slack when comparing a bridge total to GD: the xG terms cancel, leaving ~1e-13 noise. */
export const BRIDGE_TOLERANCE = 1e-9;
