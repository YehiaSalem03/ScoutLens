import { z } from 'zod';
import { defineDataTool } from './types';

const schema = z.strictObject({
  name: z.string().min(1).max(80).describe('Team name.'),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

export const teamReportTool = defineDataTool({
  name: 'team_report',
  description:
    'Everything about one team: results against expected and why, attack, defence and pressing with league ranks, formations, strongest and weakest positions, set pieces, home and away, five-match blocks, key players. Use for how a team plays or why a season went as it did.',
  schema,
  run: (args, deps) => deps.data.teamReport(args),
});
