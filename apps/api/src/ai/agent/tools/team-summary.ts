import { z } from 'zod';
import { CardBuilder } from '../../../cards/card';
import { foldName } from '../../grounding/validator';
import { ToolInputError, defineTool } from './types';

const schema = z.object({
  team_id: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Team id, when known from an earlier result.'),
  team_name: z
    .string()
    .max(80)
    .optional()
    .describe('Team name (or part of it) when the id is not known.'),
  comp: z
    .string()
    .max(40)
    .optional()
    .describe("Competition-season id; defaults to the team's fullest season."),
  window: z
    .enum(['last_5', 'last_10', 'season'])
    .optional()
    .describe('Match window for the recent-form cards. Default last_5.'),
});

export const teamSummaryTool = defineTool({
  name: 'team_summary',
  description:
    'A team: league position, points, expected points, points left on the table, hero metrics and recommended actions. Charts via emit_chart: gd_bridge, weak_positions, xpts_by_match, team_league.',
  schema,
  async run(args, deps) {
    if (args.team_id === undefined && !args.team_name)
      throw new ToolInputError('Give team_id or team_name.');
    const table = await deps.teams.leagueTable(args.comp);
    let row =
      args.team_id !== undefined ? table.rows.find((r) => r.team_id === args.team_id) : undefined;
    if (!row && args.team_name) {
      const wanted = foldName(args.team_name);
      const hits = table.rows.filter((r) => foldName(r.name).includes(wanted));
      const exact = hits.filter((r) => foldName(r.name) === wanted);
      const pick = exact.length === 1 ? exact : hits;
      if (pick.length > 1)
        throw new ToolInputError(
          `"${args.team_name}" matches several teams: ${pick.map((r) => r.name).join(', ')}. Use a fuller name.`,
        );
      row = pick[0];
    }
    if (!row) throw new ToolInputError('No team in this competition-season matches that.');
    const compSeason = table.comp_season;
    const header = await deps.teams.header(row.team_id, compSeason);
    const dashboard = await deps.teams.dashboard(row.team_id, compSeason, args.window ?? 'last_5');
    const league = new CardBuilder({
      id: 'team_league',
      title: `${header.name} in the league`,
      type: 'kpi',
      subtitle: `${table.competition_name ?? compSeason}${table.season_name ? ` ${table.season_name}` : ''}`,
      kpis: [
        { id: 'rank', label: 'League position', value: row.rank },
        { id: 'pts', label: 'Points', value: row.pts },
        { id: 'xpts', label: 'Expected points', value: row.xpts },
        {
          id: 'points_left',
          label: 'Points left on the table (expected minus actual)',
          value: row.points_left,
        },
        { id: 'gd', label: 'Goal difference', value: row.gd },
        { id: 'xgd', label: 'Expected goal difference', value: row.xgd },
      ],
    });
    return {
      title: `Summary of ${header.name}`,
      summary: `${header.name} are ${row.rank}${ordinal(row.rank)} with ${row.pts} points from ${row.matches} matches; expected points ${row.xpts.toFixed(1)}.`,
      entities: [{ kind: 'team', id: header.team_id, name: header.name }],
      cards: [league.toCard(), ...dashboard.charts],
      figureCardIds: ['team_league', 'points_left', 'hero_kpis'],
      caveats: [...table.caveats, ...header.caveats],
    };
  },
});

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  return ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
}
