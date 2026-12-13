/**
 * The actions card: rule detectors run over the other team cards.
 *
 * Design position: the card gets its inputs by building the same cards the page shows (through
 * the request's memo, so nothing is computed twice), then hands only those cards to the rule
 * detectors in `ai/actions`. An input card that failed or is empty is reported in `meta` and a
 * caveat, so "no action fired" is never confused with "the rules could not run".
 */
import type { Card } from '@scoutlens/shared';
import { TUNABLES } from '@scoutlens/shared';
import { ACTION_RULES, detectActions, type Action, type ActionInputs } from '../ai/actions';
import { CardBuilder } from '../cards/card';
import type { TeamCtx } from './context';
import { buildGdBridge } from './gd-bridge';
import { buildPointsLeft, buildTeamStyle } from './season-cards';
import { buildWeakPositions } from './weak-positions';

type InputId = keyof ActionInputs['cards'];

const INPUT_BUILDERS: Record<InputId, (ctx: TeamCtx) => Promise<CardBuilder>> = {
  points_left: buildPointsLeft,
  gd_bridge: buildGdBridge,
  weak_positions: buildWeakPositions,
  team_style: buildTeamStyle,
};

export async function buildActions(ctx: TeamCtx): Promise<CardBuilder> {
  const cards: ActionInputs['cards'] = {};
  const unavailable: { card_id: string; reason: string }[] = [];
  for (const [id, build] of Object.entries(INPUT_BUILDERS) as [
    InputId,
    (c: TeamCtx) => Promise<CardBuilder>,
  ][]) {
    try {
      const card: Card = (await ctx.memo(id, () => build(ctx))).toCard();
      if (card.has_data) cards[id] = card;
      else unavailable.push({ card_id: id, reason: card.empty_reason ?? 'empty' });
    } catch (error) {
      unavailable.push({ card_id: id, reason: `card failed: ${String(error)}` });
    }
  }

  const actions = detectActions({ teamId: ctx.teamId, compSeason: ctx.compSeason, cards });
  const base = {
    id: 'actions',
    title: 'Recommended actions',
    type: 'table' as const,
    subtitle: 'Rules over the cards on this page',
  };
  const meta = {
    rules: ACTION_RULES,
    inputs_unavailable: unavailable,
    columns: [
      { key: 'title', label: 'Action' },
      { key: 'detail', label: 'Why' },
    ],
  };
  const note = unavailable.length
    ? `Rules reading ${unavailable.map((u) => u.card_id).join(', ')} did not run (the card has no data).`
    : null;

  if (actions.length === 0) {
    return new CardBuilder({
      ...base,
      emptyReason:
        unavailable.length === INPUT_BUILDERS_COUNT
          ? 'No rule could run: none of the cards the rules read has data.'
          : `No rule fired: no position group is in the bottom or top third, finishing and points are within ${TUNABLES.teamView.finishingActionGoals.value} goals and ${TUNABLES.teamView.pointsGapActionPoints.value} points of expectation, and set pieces are under ${Math.round(TUNABLES.teamView.setPieceXgShare.value * 100)}% of xG.`,
      meta,
      caveats: note ? [note] : [],
    });
  }
  const count = (tone: Action['tone']) => actions.filter((a) => a.tone === tone).length;
  return new CardBuilder({
    ...base,
    rows: actions as unknown as Record<string, unknown>[],
    insight: `${actions.length} action${actions.length === 1 ? '' : 's'}: ${count('risk')} to address, ${count('opportunity')} to use, ${count('positive')} good sign${count('positive') === 1 ? '' : 's'}.`,
    meta,
    caveats: note ? [note] : [],
  });
}

const INPUT_BUILDERS_COUNT = Object.keys(INPUT_BUILDERS).length;
