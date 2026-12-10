/**
 * Goal-difference bridge card.
 *
 *   xG difference + finishing + goalkeeping/opposition finishing + own goals = goal difference
 *
 * Design position: the four bars are differences of the same sums the `team_season` row stores
 * (xG for/against, goals for/against, own goals for/against), so they add back to GD up to float
 * noise. The formula is re-implemented here from those columns (the pipeline's `bridge.ts`
 * cannot be imported: Node resolves it as TS source but the API bundles with Vite). A bridge that
 * fails to close is a bug in the data, not something to round away, so the builder throws and
 * `buildDashboard` names the card in `failed_charts` rather than drawing a waterfall that lies.
 */
import { CardBuilder } from '../cards/card';
import type { TeamCtx } from './context';

export interface BridgeInput {
  gf: number;
  ga: number;
  ownGoalsFor: number;
  ownGoalsAgainst: number;
  xgFor: number;
  xgAgainst: number;
}

export interface Bridge {
  xgDifference: number;
  finishing: number;
  goalkeepingAndOppositionFinishing: number;
  ownGoals: number;
  goalDifference: number;
}

export function gdBridge(r: BridgeInput): Bridge {
  return {
    xgDifference: r.xgFor - r.xgAgainst,
    // Goals from shots (own goals excluded: they are not finishing) minus the xG of those shots.
    finishing: r.gf - r.ownGoalsFor - r.xgFor,
    goalkeepingAndOppositionFinishing: r.xgAgainst - (r.ga - r.ownGoalsAgainst),
    ownGoals: r.ownGoalsFor - r.ownGoalsAgainst,
    goalDifference: r.gf - r.ga,
  };
}

export function bridgeTotal(b: Bridge): number {
  return b.xgDifference + b.finishing + b.goalkeepingAndOppositionFinishing + b.ownGoals;
}

/** Float slack when comparing the bar total to GD: the xG terms cancel, leaving ~1e-13 noise. */
export const BRIDGE_TOLERANCE_GOALS = 1e-9;

const signed = (n: number): string => `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(1)}`;

export async function buildGdBridge(ctx: TeamCtx): Promise<CardBuilder> {
  const s = await ctx.season();
  const base = {
    id: 'gd_bridge',
    title: 'From expected to actual goal difference',
    type: 'waterfall' as const,
    subtitle: 'Season to date',
  };
  if (s.matches === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The team has played no matches in this competition-season.',
    });
  }
  const b = gdBridge({
    gf: s.gf,
    ga: s.ga,
    ownGoalsFor: s.own_goals_for,
    ownGoalsAgainst: s.own_goals_against,
    xgFor: s.xg_for,
    xgAgainst: s.xg_against,
  });
  const residual = bridgeTotal(b) - b.goalDifference;
  if (Math.abs(residual) > BRIDGE_TOLERANCE_GOALS) {
    throw new Error(`GD bridge does not close for team ${ctx.teamId}: residual ${residual}.`);
  }

  const bars: [string, string, number][] = [
    ['xg_difference', 'xG difference', b.xgDifference],
    ['finishing', 'Finishing', b.finishing],
    [
      'goalkeeping_and_opposition_finishing',
      'Goalkeeping and opposition finishing',
      b.goalkeepingAndOppositionFinishing,
    ],
    ['own_goals', 'Own goals', b.ownGoals],
  ];
  let running = 0;
  const rows: Record<string, unknown>[] = bars.map(([key, label, value]) => {
    const start = running;
    running += value;
    return { key, label, value, kind: 'delta', start, end: running };
  });
  rows.push({
    key: 'goal_difference',
    label: 'Goal difference',
    value: b.goalDifference,
    kind: 'total',
    start: 0,
    end: b.goalDifference,
  });

  return new CardBuilder({
    ...base,
    labels: rows.map((r) => String(r['label'])),
    rows,
    insight: `Goal difference ${signed(b.goalDifference)}: xG difference ${signed(b.xgDifference)}, finishing ${signed(b.finishing)}, goalkeeping and opposition finishing ${signed(b.goalkeepingAndOppositionFinishing)}, own goals ${signed(b.ownGoals)}.`,
    meta: {
      closes: true,
      residual,
      matches: s.matches,
      definition:
        'Finishing = goals from shots - xG for. Goalkeeping and opposition finishing = xG against - goals against from shots.',
    },
  });
}
