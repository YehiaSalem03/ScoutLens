/**
 * Game-state split: how a player's output changes while his team is winning, drawing or losing.
 *
 * Design position: the pipeline does the splitting (player_season_state_metric), so this card
 * only reads and lays out. The caveat is part of the card, not the narration: a per-90 over a few
 * minutes in a state moves by a third on one action, so any state under `minStateMinutes` is named.
 * The figures describe a context, not quality: a team that is ahead sits deeper and shoots less.
 */
import { TUNABLES, METRICS_CATALOG } from '@scoutlens/shared';
import { CardBuilder } from '../cards/card';
import type { PlayerCtx } from './context';

const STATES = ['winning', 'drawing', 'losing'] as const;
type State = (typeof STATES)[number];

const STATE_LABEL: Record<State, string> = {
  winning: 'Winning',
  drawing: 'Drawing',
  losing: 'Losing',
};

interface StateRow {
  state: State;
  metric_id: string;
  minutes: number;
  per90: number | null;
}

const round = (v: number, dp: number): number => Math.round(v * 10 ** dp) / 10 ** dp;

export async function buildGameState(ctx: PlayerCtx): Promise<CardBuilder> {
  const base = {
    id: 'game_state',
    title: 'Game state',
    type: 'table' as const,
    subtitle: 'Per 90 while the team is winning, drawing and losing; whole competition-season',
  };
  if (!ctx.positionGroup) {
    return new CardBuilder({
      ...base,
      emptyReason: 'The player has no position group in this competition-season.',
    });
  }
  const group = ctx.positionGroup;
  const defs = METRICS_CATALOG.filter((m) => m.gameState && m.groups.includes(group));
  if (defs.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason: 'No game-state metric applies to this position group.',
    });
  }
  const data = await ctx.db.all<StateRow>(
    `SELECT state, metric_id, minutes, per90 FROM player_season_state_metric WHERE player_id = ? AND comp_season = ?`,
    [ctx.playerId, ctx.compSeason],
  );
  const byKey = new Map(data.map((r) => [`${r.state}|${r.metric_id}`, r]));
  const minutes = Object.fromEntries(
    STATES.map((s) => [s, data.find((r) => r.state === s)?.minutes ?? 0]),
  ) as Record<State, number>;
  const rows = defs.flatMap((def) => {
    if (!STATES.some((s) => byKey.has(`${s}|${def.id}`))) return [];
    return [
      {
        metric_id: def.id,
        label: `${def.label} (${def.unit})`,
        ...Object.fromEntries(
          STATES.map((s) => {
            const v = byKey.get(`${s}|${def.id}`)?.per90;
            return [s, v === null || v === undefined ? null : round(v, 2)];
          }),
        ),
      },
    ];
  });
  if (rows.length === 0 || STATES.every((s) => minutes[s] === 0)) {
    return new CardBuilder({
      ...base,
      emptyReason:
        'No game-state split is available for this player in this competition-season (no minutes in a recorded score state).',
    });
  }
  const minutesRow = {
    metric_id: 'minutes',
    label: 'Minutes in state',
    ...Object.fromEntries(STATES.map((s) => [s, round(minutes[s], 0)])),
  };
  const bar = TUNABLES.gameState.minStateMinutes.value;
  const card = new CardBuilder({
    ...base,
    rows: [minutesRow, ...rows],
    meta: {
      comp_season: ctx.compSeason,
      position_group: group,
      min_state_minutes: bar,
      columns: [
        { key: 'label', label: 'Metric' },
        ...STATES.map((s) => ({ key: s, label: STATE_LABEL[s] })),
      ],
    },
  });
  const thin = STATES.filter((s) => minutes[s] < bar);
  if (thin.length > 0) {
    card.note(
      `Small sample: ${thin.map((s) => `${s} (${round(minutes[s], 0)} min)`).join(', ')} ${thin.length === 1 ? 'is' : 'are'} under ${bar} minutes, so ${thin.length === 1 ? 'its' : 'their'} per-90 figures can swing on a single action.`,
    );
  }
  card.note(
    'Game state is the score when each action happened. A side that is ahead or behind plays differently, so read the columns as context, not as quality.',
  );
  return card;
}
