import { z } from 'zod';
import { defineTool, describePlayer } from './types';

/** Cards whose figures become placeholders; the radar and pitch cards are drawn, not narrated. */
const FIGURE_CARDS = ['highlights', 'key_metrics_table', 'form_trend'];

const schema = z.object({
  player_id: z.number().int().positive().describe('Player id from search_players.'),
  comp: z
    .string()
    .max(40)
    .optional()
    .describe("Competition-season id; defaults to the player's fullest season."),
  window: z
    .enum(['last_5', 'last_10', 'season'])
    .optional()
    .describe('Match window for the form comparison. Default last_5.'),
});

export const playerProfileTool = defineTool({
  name: 'get_player_profile',
  description:
    "A player's profile: highlights, key metrics with percentiles within the position group, and form. Charts available via emit_chart: radar, form_trend, key_metrics_table.",
  schema,
  async run(args, deps) {
    const header = await deps.players.header(args.player_id, args.comp);
    const dashboard = await deps.players.dashboard(
      args.player_id,
      args.comp ?? header.comp_season,
      args.window ?? 'last_5',
    );
    const descriptor = describePlayer(header.position_group, header.role_label);
    const caveats = [...dashboard.charts.flatMap((c) => c.caveats)].slice(0, 4);
    if (header.age_at_start === null) caveats.push('Age is unknown for this player.');
    return {
      title: `Profile of ${header.name}`,
      summary: `${header.name}: ${header.matches} matches, ${Math.round(header.minutes)} minutes in ${header.competition_name ?? header.comp_season}${header.season_name ? ` ${header.season_name}` : ''}.`,
      entities: [
        {
          kind: 'player',
          id: header.player_id,
          name: header.name,
          ...(descriptor ? { descriptor } : {}),
        },
      ],
      cards: dashboard.charts,
      figureCardIds: FIGURE_CARDS,
      caveats,
    };
  },
});
