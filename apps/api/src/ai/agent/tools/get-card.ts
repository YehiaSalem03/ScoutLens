import type { Card } from '@scoutlens/shared';
import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import type { MatchDetail, MatchStats } from '../../../matches/matches.schemas';
import type { ToolEntity } from '../agent-state';
import { ToolInputError, defineTool, describePlayer, type AgentDeps } from './types';

const schema = z.object({
  view: z.enum(['player', 'team', 'compare', 'match']),
  id: z.number().int().positive().optional().describe('Player, team or match id.'),
  ids: z
    .array(z.number().int().positive())
    .min(2)
    .max(3)
    .optional()
    .describe('Two or three player ids, for the compare view.'),
  card_id: z
    .string()
    .min(1)
    .max(60)
    .describe(
      'Card id, e.g. form_trend, key_metrics_table, gd_bridge, weak_positions, xpts_by_match, radar_overlay, metric_table, compare_context, match_stats.',
    ),
  comp: z.string().max(40).optional(),
  window: z.enum(['last_5', 'last_10', 'season']).optional(),
});

/** The match's team totals as one table card: a row per statistic, home then away. */
function matchStatsCard(detail: MatchDetail, stats: MatchStats): Card {
  const keys: Array<[keyof MatchStats['teams']['home'], string]> = [
    ['goals', 'Goals'],
    ['xg', 'Expected goals (xG)'],
    ['shots', 'Shots'],
    ['shots_on_target', 'Shots on target'],
    ['big_chances', 'Big chances'],
    ['possession_pct', 'Share of passes'],
    ['passes', 'Passes'],
    ['pass_pct', 'Pass accuracy'],
    ['corners', 'Corners'],
    ['fouls', 'Fouls'],
    ['saves', 'Saves'],
    ['xt', 'Threat created (xT)'],
  ];
  const rows = keys.flatMap(([key, label]) => {
    const home = stats.teams.home[key];
    const away = stats.teams.away[key];
    return home === null && away === null ? [] : [{ label, home, away }];
  });
  return new CardBuilder({
    id: 'match_stats',
    title: 'Match stats',
    type: 'table',
    subtitle: `${detail.home.name} (home) against ${detail.away.name} (away)`,
    rows,
    emptyReason: rows.length ? null : 'No team statistics could be read for this match.',
  }).toCard();
}

async function load(
  args: z.infer<typeof schema>,
  deps: AgentDeps,
): Promise<{ title: string; entities: ToolEntity[]; card: Card; caveats: string[] }> {
  const window = args.window ?? 'last_5';
  const missing = (what: string): never => {
    throw new ToolInputError(`The ${args.view} view needs ${what}.`);
  };
  const pick = (charts: Card[], label: string): Card => {
    const card = charts.find((c) => c.id === args.card_id);
    if (!card) {
      throw new ToolInputError(
        `No card "${args.card_id}" on this ${label}. Available: ${charts.map((c) => c.id).join(', ')}.`,
      );
    }
    return card;
  };

  if (args.view === 'compare') {
    const ids = args.ids ?? missing('ids (two or three player ids)');
    const dashboard = await deps.compare.compare(ids.join(','), args.comp);
    const card = pick(dashboard.charts, 'compare dashboard');
    const entities: ToolEntity[] = [];
    for (const id of ids) {
      const h = await deps.players.header(id, args.comp);
      const descriptor = describePlayer(h.position_group, h.role_label);
      entities.push({
        kind: 'player',
        id: h.player_id,
        name: h.name,
        ...(descriptor ? { descriptor } : {}),
      });
    }
    return {
      title: `${card.title} for ${entities.map((e) => e.name).join(' and ')}`,
      entities,
      card,
      caveats: card.caveats.slice(0, 4),
    };
  }

  const id = args.id ?? missing('id');
  if (args.view === 'match') {
    const [detail, stats] = await Promise.all([deps.matches.detail(id), deps.matches.stats(id)]);
    const card = pick([matchStatsCard(detail, stats)], 'match');
    const entities: ToolEntity[] = [];
    for (const [side, ref] of [
      ['home', detail.home],
      ['away', detail.away],
    ] as const) {
      entities.push({ kind: 'team', id: ref.team_id, name: ref.name, descriptor: `${side} side` });
    }
    return {
      title: `${card.title} for ${detail.home.name} against ${detail.away.name}`,
      entities,
      card,
      caveats: card.caveats.slice(0, 4),
    };
  }

  const [header, dashboard] =
    args.view === 'player'
      ? await Promise.all([
          deps.players.header(id, args.comp),
          deps.players.dashboard(id, args.comp, window),
        ])
      : await Promise.all([
          deps.teams.header(id, args.comp),
          deps.teams.dashboard(id, args.comp, window),
        ]);
  const card = pick(dashboard.charts, `${args.view} dashboard`);
  return {
    title: `${card.title} for ${header.name}`,
    entities: [{ kind: args.view, id, name: header.name }],
    card,
    caveats: card.caveats.slice(0, 4),
  };
}

export const getCardTool = defineTool({
  name: 'get_card',
  description:
    'Fetch one dashboard card by id, for a figure the other tools did not return. Views: player and team (id), compare (ids), match (id, card match_stats). Use it first when the user is asking about a card on their screen.',
  schema,
  async run(args, deps) {
    const { title, entities, card, caveats } = await load(args, deps);
    return {
      title,
      summary: card.insight || title,
      entities,
      cards: [card],
      caveats,
    };
  },
});
