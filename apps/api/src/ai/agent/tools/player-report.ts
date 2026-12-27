import { z } from 'zod';
import { defineDataTool } from './types';

const schema = z.strictObject({
  name: z.string().min(1).max(80).describe('Player name, nickname or surname.'),
  comp: z.string().max(40).optional().describe('Competition-season id; default fullest.'),
});

export const playerReportTool = defineDataTool({
  name: 'player_report',
  description:
    'Everything about one player: role, minutes, age, position rating, metrics with percentiles in their position, finishing against xG, first half of the season against the second, most similar players. Use for a report, strengths, weaknesses or form, and once per player to compare.',
  schema,
  run: (args, deps) => deps.data.playerReport(args),
});
