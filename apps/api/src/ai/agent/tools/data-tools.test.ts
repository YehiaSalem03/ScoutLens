import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { findMatchesTool } from './find-matches';
import { playerReportTool } from './player-report';
import { rankPlayersTool } from './rank-players';
import { rankTeamsTool } from './rank-teams';
import { teamReportTool } from './team-report';
import type { DataDeps } from './types';

const cases = [
  [rankPlayersTool, 'rankPlayers', { metrics: ['np_goals', 'goals_minus_xg'] }],
  [playerReportTool, 'playerReport', { name: 'Kane' }],
  [teamReportTool, 'teamReport', { name: 'Spurs' }],
  [rankTeamsTool, 'rankTeams', { measure: 'ppda' }],
  [findMatchesTool, 'findMatches', { team: 'Spurs', last_n: 3 }],
] as const;

describe('data tools', () => {
  it.each(cases)('$0.name passes its arguments to the data service', async (tool, method, args) => {
    const run = vi.fn(async () => ({ title: 't', data: {}, entities: [], caveats: [] }));
    const deps = { data: { [method]: run } } as unknown as DataDeps;
    await tool.run(tool.schema.parse(args), deps);
    expect(run).toHaveBeenCalledWith(args);
    expect(() => z.toJSONSchema(tool.schema)).not.toThrow();
  });

  it('refuses unknown metrics, measures and more than five metrics', () => {
    expect(rankPlayersTool.schema.safeParse({ metrics: ['market_value'] }).success).toBe(false);
    const six = ['np_goals', 'npxg', 'xa', 'assists', 'vaep', 'sca'];
    expect(rankPlayersTool.schema.safeParse({ metrics: six }).success).toBe(false);
    expect(rankTeamsTool.schema.safeParse({ measure: 'wages' }).success).toBe(false);
    expect(rankPlayersTool.schema.safeParse({ similar_to: 'Kane' }).success).toBe(true);
  });

  it('takes a midfield group and the rating order', () => {
    const best = { midfield: 'eight', order_by: 'position_rating' };
    expect(rankPlayersTool.schema.safeParse(best).success).toBe(true);
    expect(rankPlayersTool.schema.safeParse({ midfield: 'ten' }).success).toBe(false);
  });

  it('refuses a filter it does not know, rather than dropping it and answering something else', () => {
    expect(findMatchesTool.schema.safeParse({ team: 'Spurs', last: 3 }).success).toBe(false);
    for (const [tool, , args] of cases) {
      expect(tool.schema.safeParse({ ...args, made_up: 1 }).success).toBe(false);
    }
  });
});
