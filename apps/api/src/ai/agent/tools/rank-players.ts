import { POSITION_GROUPS } from '@scoutlens/shared';
import { z } from 'zod';
import {
  RANK_DEFAULT_LIMIT,
  RANK_MAX_LIMIT,
  RANK_METRIC_IDS,
  RANK_ORDERS,
} from '../data/rank-players.query';
import { defineDataTool } from './types';

const schema = z.strictObject({
  metrics: z
    .array(z.enum(RANK_METRIC_IDS))
    .min(1)
    .max(5)
    .optional()
    .describe(
      'One to five metrics the question is about; a player must be good at all of them. goals counts penalties; goals_minus_xg is finishing against xG. Optional only with similar_to.',
    ),
  position: z.array(z.enum(POSITION_GROUPS)).optional().describe('Position groups.'),
  age_min: z.number().min(10).max(60).optional(),
  age_max: z
    .number()
    .min(10)
    .max(60)
    .optional()
    .describe('Oldest age at the season start. "under 25" is 24.99.'),
  min_minutes: z.number().min(0).max(10_000).optional().describe('Default 900.'),
  max_minutes: z.number().min(0).max(10_000).optional(),
  team: z.string().max(80).optional().describe('Only this team.'),
  exclude_teams: z.array(z.string().max(80)).max(10).optional(),
  similar_to: z
    .string()
    .max(80)
    .optional()
    .describe('A player name: rank only the players most like them.'),
  midfield: z
    .enum(['six', 'eight'])
    .optional()
    .describe('six: holding midfielders; eight: box-to-box or playmakers.'),
  order_by: z
    .enum(RANK_ORDERS)
    .optional()
    .describe(
      'rate (default) is per 90 or percentage. season_total for top scorer or most assists. minutes for most played. position_rating: best rated centre-backs, or one midfield group.',
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(RANK_MAX_LIMIT)
    .optional()
    .describe(`Default ${RANK_DEFAULT_LIMIT}.`),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

export const rankPlayersTool = defineDataTool({
  name: 'rank_players',
  description:
    'Shortlist or rank players on one or several metrics, with position, age, minutes and team filters, or among players similar to one. Use for "best", "find me", "who creates most", "who overperformed".',
  schema,
  run: (args, deps) => deps.data.rankPlayers(args),
});
