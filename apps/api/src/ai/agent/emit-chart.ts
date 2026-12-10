/**
 * `emit_chart`: show a result the agent already fetched as a card in the chat.
 *
 * Design position: the model supplies a HANDLE, never data. The card is the one the server built
 * from the tool's own query, so a chart in the chat can show only figures a tool returned (PLAN
 * section 4: "refuses without a prior query and rebuilds from the stored handle"). Three refusals,
 * each returned to the model as a normal tool result so it can recover rather than crash the turn:
 * nothing queried yet, an unknown handle or card, or the per-turn chart cap.
 */
import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import type { AgentState } from './agent-state';

export const emitChartSchema = z.object({
  handle: z
    .string()
    .regex(/^q\d+$/)
    .describe('Handle of an earlier tool result, e.g. q1.'),
  card_id: z
    .string()
    .max(60)
    .optional()
    .describe('Which card of that result; optional when it has one card with data.'),
});

export const EMIT_CHART_DESCRIPTION =
  'Show a chart or table from an earlier tool result in the chat. Pass only the handle (and card_id when the result has several cards); you cannot supply data.';

export interface EmitChartReply {
  ok: boolean;
  message: string;
}

export function emitChart(
  args: z.infer<typeof emitChartSchema>,
  state: AgentState,
): EmitChartReply {
  if (!state.queried) {
    return {
      ok: false,
      message: 'Call a data tool first. emit_chart only draws a result you have already fetched.',
    };
  }
  const stored = state.results.get(args.handle);
  if (!stored) {
    return {
      ok: false,
      message: `No result with handle ${args.handle}. Handles so far: ${[...state.results.keys()].join(', ')}.`,
    };
  }
  const drawable = stored.outcome.cards.filter((c) => c.has_data);
  if (drawable.length === 0) {
    return { ok: false, message: `Result ${args.handle} has no card with data to draw.` };
  }
  const card = args.card_id
    ? drawable.find((c) => c.id === args.card_id)
    : drawable.length === 1
      ? drawable[0]
      : undefined;
  if (!card) {
    return {
      ok: false,
      message: args.card_id
        ? `Result ${args.handle} has no card "${args.card_id}" with data. Cards: ${drawable.map((c) => c.id).join(', ')}.`
        : `Result ${args.handle} has several cards; pass card_id. Cards: ${drawable.map((c) => c.id).join(', ')}.`,
    };
  }
  if (state.emitted.includes(card))
    return { ok: true, message: `Card ${card.id} is already shown.` };
  if (state.emitted.length >= TUNABLES.ai.agentMaxChartsPerTurn.value) {
    return {
      ok: false,
      message: `At most ${TUNABLES.ai.agentMaxChartsPerTurn.value} charts per answer.`,
    };
  }
  state.emitted.push(card);
  return { ok: true, message: `Card ${card.id} will be shown with the answer.` };
}
