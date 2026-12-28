/**
 * Goal-difference bridge card.
 *
 *   xG difference + finishing + goalkeeping/opposition finishing + own goals = goal difference
 *
 * The four bars come from the shared `gdBridge` over the sums the `team_season` row stores. A
 * bridge that fails to close is a bug in the data, not something to round away, so the builder
 * throws and `buildDashboard` names the card in `failed_charts` rather than drawing a waterfall
 * that lies.
 */
import { BRIDGE_TOLERANCE, bridgeTotal, gdBridge } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { TeamCtx } from './context';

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
  if (Math.abs(residual) > BRIDGE_TOLERANCE) {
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
