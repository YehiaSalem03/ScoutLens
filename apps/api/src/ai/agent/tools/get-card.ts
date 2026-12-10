import { z } from 'zod';
import { ToolInputError, defineTool } from './types';

const schema = z.object({
  view: z.enum(['player', 'team']),
  id: z.number().int().positive().describe('Player or team id.'),
  card_id: z
    .string()
    .min(1)
    .max(60)
    .describe(
      'Card id, e.g. form_trend, key_metrics_table, gd_bridge, weak_positions, xpts_by_match.',
    ),
  comp: z.string().max(40).optional(),
  window: z.enum(['last_5', 'last_10', 'season']).optional(),
});

export const getCardTool = defineTool({
  name: 'get_card',
  description: 'Fetch one dashboard card by id, for a figure the other tools did not return.',
  schema,
  async run(args, deps) {
    const window = args.window ?? 'last_5';
    const [header, dashboard] =
      args.view === 'player'
        ? await Promise.all([
            deps.players.header(args.id, args.comp),
            deps.players.dashboard(args.id, args.comp, window),
          ])
        : await Promise.all([
            deps.teams.header(args.id, args.comp),
            deps.teams.dashboard(args.id, args.comp, window),
          ]);
    const card = dashboard.charts.find((c) => c.id === args.card_id);
    if (!card) {
      throw new ToolInputError(
        `No card "${args.card_id}" on this ${args.view} dashboard. Available: ${dashboard.charts.map((c) => c.id).join(', ')}.`,
      );
    }
    return {
      title: `${card.title} for ${header.name}`,
      summary: card.insight || `${card.title} for ${header.name}.`,
      entities: [{ kind: args.view, id: args.id, name: header.name }],
      cards: [card],
      caveats: card.caveats.slice(0, 4),
    };
  },
});
