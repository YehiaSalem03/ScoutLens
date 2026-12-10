import { z } from 'zod';
import { defineTool, describePlayer } from './types';

const schema = z.object({
  ids: z
    .array(z.number().int().positive())
    .min(2)
    .max(3)
    .describe('Two or three different player ids from search_players.'),
  comp: z
    .string()
    .max(40)
    .optional()
    .describe('Competition-season id; defaults to each own fullest season.'),
});

export const comparePlayersTool = defineTool({
  name: 'compare_players',
  description:
    'Compare two or three players on the same metrics. Charts available via emit_chart: radar_overlay, metric_table.',
  schema,
  async run(args, deps) {
    const dashboard = await deps.compare.compare(args.ids.join(','), args.comp);
    const headers = [];
    for (const id of args.ids) headers.push(await deps.players.header(id, args.comp));
    return {
      title: `Compared ${headers.map((h) => h.name).join(' and ')}`,
      summary: `Compared ${headers.map((h) => h.name).join(' with ')} on their shared metrics.`,
      entities: headers.map((h) => {
        const descriptor = describePlayer(h.position_group, h.role_label);
        return {
          kind: 'player' as const,
          id: h.player_id,
          name: h.name,
          ...(descriptor ? { descriptor } : {}),
        };
      }),
      cards: dashboard.charts,
      figureCardIds: ['metric_table'],
      caveats: dashboard.charts.flatMap((c) => c.caveats).slice(0, 4),
    };
  },
});
