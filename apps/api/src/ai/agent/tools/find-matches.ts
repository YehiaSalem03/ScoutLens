import { z } from 'zod';
import { MATCHES_DEFAULT_LAST, MATCHES_MAX_LAST } from '../data/find-matches.query';
import { defineDataTool } from './types';

const schema = z.strictObject({
  match_id: z.number().int().positive().optional().describe('One match, if its id is known.'),
  team: z.string().max(80).optional().describe('Team name. Needed without match_id.'),
  opponent: z.string().max(80).optional().describe('Only matches against this team.'),
  last_n: z
    .number()
    .int()
    .min(1)
    .max(MATCHES_MAX_LAST)
    .optional()
    .describe(`Latest matches. Default ${MATCHES_DEFAULT_LAST} without an opponent.`),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

export const findMatchesTool = defineDataTool({
  name: 'find_matches',
  description:
    'Matches of a team (against one opponent, or its last N) or one match: score, xG both ways, date and totals; for one or two matches also scorers and best performers. One call covers both teams of a meeting.',
  schema,
  run: (args, deps) => deps.data.findMatches(args),
});
