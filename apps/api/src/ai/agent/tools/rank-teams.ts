import { z } from 'zod';
import {
  RANK_TEAMS_DEFAULT_LIMIT,
  RANK_TEAMS_MAX_LIMIT,
  TEAM_MEASURES,
} from '../data/rank-teams.query';
import { defineDataTool } from './types';

const schema = z.strictObject({
  measure: z.enum(TEAM_MEASURES).describe('What to rank the teams on.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(RANK_TEAMS_MAX_LIMIT)
    .optional()
    .describe(`Default ${RANK_TEAMS_DEFAULT_LIMIT}.`),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

export const rankTeamsTool = defineDataTool({
  name: 'rank_teams',
  description:
    'League order on one team measure: results, attack, defence, pressing, set pieces, over or under performance. Use for "which team" questions.',
  schema,
  run: (args, deps) => deps.data.rankTeams(args),
});
