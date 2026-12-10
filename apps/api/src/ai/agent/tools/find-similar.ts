import { TUNABLES } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { similarQuerySchema } from '../../../similarity/similarity.schemas';
import type { ToolEntity } from '../agent-state';
import { defineTool, describePlayer } from './types';

const schema = z.object({
  player_id: z.number().int().positive().describe('Player id from search_players.'),
  comp: z.string().max(40).optional(),
  max_age: z
    .number()
    .min(10)
    .max(60)
    .optional()
    .describe('Neighbours must be at most this old at the start of their season.'),
  max_minutes: z
    .number()
    .min(1)
    .max(10_000)
    .optional()
    .describe('Neighbours played at most this many minutes (under-used players).'),
  other_comps_only: z
    .boolean()
    .optional()
    .describe('Only players from other competition-seasons (needs two loaded).'),
  limit: z.number().int().min(1).max(5).optional().describe('Default 5.'),
});

export const findSimilarTool = defineTool({
  name: 'find_similar',
  description:
    'Players with a statistically similar profile to one player, with a similarity score and the metrics they share. Chart available via emit_chart: find_similar (table).',
  schema,
  async run(args, deps) {
    const query = similarQuerySchema.parse({
      ...(args.comp ? { comp: args.comp } : {}),
      ...(args.max_age !== undefined ? { maxAge: args.max_age } : {}),
      ...(args.max_minutes !== undefined ? { maxMinutes: args.max_minutes } : {}),
      ...(args.other_comps_only !== undefined
        ? { otherCompsOnly: String(args.other_comps_only) }
        : {}),
      limit: Math.min(args.limit ?? 5, TUNABLES.similarity.maxLimit.value),
    });
    const result = await deps.similarity.similar(args.player_id, query);
    const caveats = [...result.caveats];
    const oc = result.filters.other_comps_only;
    if (oc.requested && !oc.applied && oc.reason) caveats.push(oc.reason);
    const target: ToolEntity = {
      kind: 'player',
      id: result.player_id,
      name: result.name,
      ...(describePlayer(result.position_group, result.role_label)
        ? { descriptor: describePlayer(result.position_group, result.role_label) as string }
        : {}),
    };
    const rows = result.results.map((r) => ({
      label: r.name,
      player_id: r.player_id,
      score: r.score,
      minutes: r.minutes,
      ...(r.age_at_start !== null ? { age: r.age_at_start } : {}),
    }));
    const card = new CardBuilder({
      id: 'find_similar',
      title: `Players similar to ${result.name}`,
      type: 'table',
      subtitle: 'Weighted cosine similarity of z-score profiles; 1 is identical',
      rows,
      emptyReason:
        rows.length === 0 ? (result.reason ?? 'No similar players matched the filters.') : null,
    });
    return {
      title: `Similar to ${result.name}`,
      summary: !result.available
        ? (result.reason ?? 'No similarity profile exists for this player.')
        : rows.length === 0
          ? 'No similar players matched the filters.'
          : `Most similar to ${result.name}: ${result.results.map((r) => r.name).join(', ')}.`,
      entities: [
        target,
        ...result.results.map((r): ToolEntity => ({
          kind: 'player',
          id: r.player_id,
          name: r.name,
          ...(describePlayer(r.position_group, r.role_label)
            ? { descriptor: describePlayer(r.position_group, r.role_label) as string }
            : {}),
        })),
      ],
      cards: [card.toCard()],
      caveats,
    };
  },
});
